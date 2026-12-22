import {
  DialogButton,
  GamepadEvent,
  TextField,
  Focusable,
  GamepadButton,
  quickAccessControlsClasses,
  findModuleExport,
  findVar,
} from "@decky/ui";
import { call, addEventListener, removeEventListener } from "@decky/api";
import { FC, useRef, useState, useEffect } from "react";
import { IDisposable, Terminal as XTermTerminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import XTermCSS from "../common/xterm_css";
import { FaBars, FaCompress, FaExpand, FaKeyboard, FaTerminal } from "react-icons/fa";
import ExtraKeys from "../common/extra_keys";
import { KeyPressTracker, Modifiers, applyModifiers, arrowKey, capturesGamepadKey, isFocusReport, isShiftEnter, keyToSequence } from "../common/keys";
import { parseTerminalIdFromPath, useRouterPath, useTerminalId } from "../common/route";
import { setShownTerminal, clearShownTerminal } from "../common/focus";
import { Config, DEFAULT_CONFIG, withDefaults } from "../common/config";
import { DEFAULT_FONT_FAMILY, buildFontFamily } from "../common/font";
import { extraKeysShown, pagePadding, terminalSize } from "../common/fit";
import { TerminalIO, openTerminalIO } from "../io";
import { cellAt, encodeWheel, isMouseEncoding, pixelAt, wheelArrows, wheelStep } from "../common/mouse";

// Steam's hook for its VirtualKeyboardManager, matched by source; no-op if Steam changes it
const isKeyboardManagerHook = (v: any) => {
  try {
    return typeof v === "function" && v.length === 0 &&
      /return\s*\([^;{}]*\)\?\.VirtualKeyboardManager\s*;?\s*\}/.test(v.toString());
  } catch {
    return false;
  }
};
// findVar (@decky/ui 5, Loader 4) also sees non-exported module variables of the ES-module client
const useKeyboardManager = (findModuleExport?.(isKeyboardManagerHook) ?? findVar?.(isKeyboardManagerHook)
  ?? (() => undefined)) as () => any;

// Steam controller events; capture_input takes them before Steam's focus navigation
const STEAM_INPUT_EVENTS = ["vgp_onbuttondown", "vgp_onbuttonup", "vgp_ondirection", "vgp_onok", "vgp_oncancel"];
const GAMEPAD_KEYS: Partial<Record<number, string>> = {
  [GamepadButton.DIR_UP]: 'ArrowUp',
  [GamepadButton.DIR_DOWN]: 'ArrowDown',
  [GamepadButton.DIR_LEFT]: 'ArrowLeft',
  [GamepadButton.DIR_RIGHT]: 'ArrowRight',
  [GamepadButton.OK]: 'Enter',
  [GamepadButton.CANCEL]: 'Escape',
};
// Holding B this long releases capture instead of sending Esc (gamepad_ab_keys)
const RELEASE_HOLD_MS = 700;
// isPageActive warns once when it has to guess from page visibility
let warnedNoRouter = false;

const Terminal: FC = () => {
  const id = useTerminalId() as string;
  const routerPath = useRouterPath();
  let keyboardManager: any;
  try {
    keyboardManager = useKeyboardManager();
  } catch (e) {
    keyboardManager = undefined;
  }
  // capture_input state; listeners read the ref, the status button the state
  const [captured, setCaptured] = useState(false);
  const capturedRef = useRef(false);
  const keyboardVisibleRef = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [shellExit, setShellExit] = useState<number | string | null>(null);
  const [modifiers, setModifiers] = useState<Modifiers>({ ctrl: false, alt: false });
  // onData handler is attached once, so it reads modifiers through a ref
  const modifiersRef = useRef<Modifiers>(modifiers);
  // input and resize are dropped once the shell is gone
  const shellEndedRef = useRef(false);

  const xtermRef = useRef<XTermTerminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const xtermDiv = useRef<HTMLDivElement | null>(null);
  const fakeInputRef = useRef<typeof TextField | null>(null);
  const ioRef = useRef<TerminalIO | null>(null);

  const sendInput = (input: string) => {
    if (!shellEndedRef.current) ioRef.current?.input(input);
  };

  // removed from the side panel while open: the backend sends no terminal_exit then
  const onTerminalGone = async () => {
    const terminal = await call<[terminal_id: string], Record<string, any> | null>("get_terminal", id);
    if (terminal === null || terminal.is_completed) markShellExited(terminal?.exitcode);
  };

  // Soft keys and typed input share the one-shot Ctrl/Alt modifiers
  const sendKey = (data: string) => {
    const current = modifiersRef.current;
    if (current.ctrl || current.alt) updateModifiers({ ctrl: false, alt: false });
    sendInput(applyModifiers(data, current));
  };

  const sendArrow = (direction: 'A' | 'B' | 'C' | 'D') =>
    sendKey(arrowKey(direction, xtermRef.current?.modes.applicationCursorKeysMode ?? false));

  // Skipping xterm's handling of Ctrl+V lets the browser fire a native paste
  // event, which xterm handles itself. If that never arrives (e.g. a synthesized
  // keystroke), fall back to reading the clipboard directly.
  const pasteFromClipboard = (xterm: XTermTerminal) => {
    const textarea = xterm.textarea;
    let pasted = false;
    const onPaste = () => { pasted = true; };
    textarea?.addEventListener('paste', onPaste, { once: true });

    setTimeout(async () => {
      textarea?.removeEventListener('paste', onPaste);
      if (pasted) return;

      try {
        const text = await navigator.clipboard.readText();
        if (text && xtermRef.current === xterm) xterm.paste(text);
      } catch (e) {
        console.error('clipboard read failed', e);
      }
    }, 100);
  };

  const fitToScreen = (isFullScreen: boolean, currentConfig: Config) => {
    const xterm = xtermRef.current;
    const res = fitAddonRef.current?.proposeDimensions();
    if (!xterm || !res?.rows || !res.cols) return;

    const size = terminalSize(res, xterm.options.fontSize ?? 12, isFullScreen, currentConfig);
    xterm.resize(size.cols, size.rows);
  };

  // Steam keeps other pages mounted, so capture must only act while this page is the one shown
  const isPageActive = () => {
    const page = xtermDiv.current;
    if (!page || page.ownerDocument.visibilityState === 'hidden') return false;
    const path = routerPath();
    if (path !== undefined) return parseTerminalIdFromPath(path) === id;
    if (!warnedNoRouter) {
      warnedNoRouter = true;
      console.warn('Decky Terminal: Steam router state unavailable; using page visibility for capture_input');
    }
    return page.isConnected && page.getClientRects().length > 0 && getComputedStyle(page).visibility !== 'hidden';
  };

  const setCapture = (on: boolean) => {
    on = on && !shellEndedRef.current;
    const was = capturedRef.current;
    capturedRef.current = on;
    setCaptured(on);
    // blur so Steam navigation takes over again
    if (!on && was) xtermRef.current?.blur();
    else if (on && !keyboardVisibleRef.current) xtermRef.current?.focus();
  };

  const markShellExited = (code: number | string | undefined) => {
    setCapture(false);
    shellEndedRef.current = true;
    setShellExit(code ?? 'unknown');
    setFullScreen(false);
  };

  // One xterm per terminal id. Every await re-checks session.alive, so an
  // unmount or id change mid-connect can't leak listeners or touch a disposed xterm.
  useEffect(() => {
    const session = { alive: true, disposables: [] as IDisposable[] };
    const xterm = new XTermTerminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: buildFontFamily(DEFAULT_FONT_FAMILY),
      rows: 10,
    });
    const fitAddon = new FitAddon();
    xterm.loadAddon(fitAddon);
    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;
    shellEndedRef.current = false;
    capturedRef.current = false;
    setCaptured(false);
    setLoaded(false);
    setTitle(null);
    setShellExit(null);

    const listen = <Args extends any[]>(event: string, listener: (...args: Args) => void) => {
      addEventListener<Args>(event, listener);
      session.disposables.push({ dispose: () => removeEventListener<Args>(event, listener) });
    };

    const connectIO = async () => {
      const localConfig = withDefaults(await call<[], Record<string, unknown>>("get_config"));
      if (!session.alive) return;
      setConfig(localConfig);

      if (!xtermDiv.current) throw new Error('xtermDiv not available');
      xterm.open(xtermDiv.current);
      // bell toasts are skipped while this page is shown in a focused window
      setShownTerminal(id, xtermDiv.current.ownerDocument);
      session.disposables.push({ dispose: () => clearShownTerminal(id) });

      if (localConfig.__version__ === 1) {
        if (localConfig.font_family.trim()) {
          const fontFamily = buildFontFamily(localConfig.font_family);

          // Make sure the font is loaded before xterm measures glyph widths
          try {
            await document.fonts.load(`${xterm.options.fontSize ?? 15}px ${fontFamily}`);
          } catch (e) {
            console.error('font load failed', e);
          }
          if (!session.alive) return;

          xterm.options.fontFamily = fontFamily;
        }

        if (localConfig.font_size) {
          xterm.options.fontSize = localConfig.font_size;
        }
      }
      xterm.options.scrollback = localConfig.scrollback;
      if (localConfig.unicode11_widths) {
        xterm.loadAddon(new Unicode11Addon());
        xterm.unicode.activeVersion = '11';
      }

      fitToScreen(false, localConfig);

      // listen before get_terminal so an exit in between is not missed
      listen<[number]>(`terminal_exit#${id}`, (code) => markShellExited(code));

      const terminalResult = await call<[terminal_id: string], Record<string, any> | null>("get_terminal", id);
      if (!session.alive) return;
      if (terminalResult === null) {
        xterm.write('\x1b[2m--- Terminal Not Found ---\x1b[0m\r\n');
        return;
      }
      if (terminalResult.title) setTitle(terminalResult.title);
      if (terminalResult.is_completed) markShellExited(terminalResult.exitcode);

      const io = openTerminalIO(id, {
        onOutput: (data) => xterm.write(data),
        onGone: () => { onTerminalGone().catch((e) => console.error('get_terminal failed', e)); },
      });
      ioRef.current = io;
      session.disposables.push({
        dispose: () => {
          io.dispose();
          if (ioRef.current === io) ioRef.current = null;
        },
      });

      // the backend parses titles from the output itself
      session.disposables.push(xterm.onTitleChange((title: string) => setTitle(title)));
      session.disposables.push(xterm.onResize((e) => {
        if (!shellEndedRef.current) io.resize(e.rows, e.cols);
      }));
      session.disposables.push(xterm.onData((data) => isFocusReport(data) ? sendInput(data) : sendKey(data)));
      // X10 mouse reports are raw bytes, not UTF-8 text
      session.disposables.push(xterm.onBinary((data: string) => {
        if (!shellEndedRef.current) io.binary(data);
      }));

      // tmux turns mouse mode on and keeps the scrollback, so the wheel must send it mouse reports
      if ((localConfig.custom_wheel_handling || terminalResult.persistent) && xtermDiv.current) {
        const container = xtermDiv.current;
        let remainder = 0;
        const onWheel = (ev: WheelEvent) => {
          const tracking = xterm.modes.mouseTrackingMode !== 'none' && xterm.modes.mouseTrackingMode !== 'x10';
          // private xterm field: if it is gone after an upgrade, leave mouse reports to xterm
          const encoding = (xterm as any)._core?.coreMouseService?.activeEncoding;
          if (tracking && !isMouseEncoding(encoding)) return;
          // capture phase on the container: xterm's own handler never sees it
          ev.preventDefault();
          ev.stopPropagation();

          const next = wheelStep(remainder, ev.deltaY, ev.deltaMode);
          remainder = next.remainder;
          if (next.step === 0) return;
          const up = next.step < 0;

          if (tracking) {
            const rect = (xterm.element?.querySelector('.xterm-screen') ?? container).getBoundingClientRect();
            const x = ev.clientX - rect.left;
            const y = ev.clientY - rect.top;
            const report = encodeWheel(encoding, {
              up, shift: ev.shiftKey, alt: ev.altKey, ctrl: ev.ctrlKey,
              col: cellAt(x, rect.width, xterm.cols), row: cellAt(y, rect.height, xterm.rows),
              x: pixelAt(x, rect.width), y: pixelAt(y, rect.height),
            });
            if (!report || shellEndedRef.current) return;
            if (report.binary) io.binary(report.data);
            else io.input(report.data);
          } else if (xterm.buffer.active.type === 'alternate') {
            sendInput(wheelArrows(up, xterm.modes.applicationCursorKeysMode));
          } else {
            xterm.scrollLines(up ? -3 : 3);
          }
        };
        container.addEventListener('wheel', onWheel, { capture: true, passive: false });
        session.disposables.push({ dispose: () => container.removeEventListener('wheel', onWheel, { capture: true }) });
      }

      // xterm allows a single custom key handler, so all overrides live here
      xterm.attachCustomKeyEventHandler((e: KeyboardEvent) => {
        if (localConfig.shift_enter_sends_meta_enter && isShiftEnter(e)) {
          if (e.type === 'keydown') sendInput('\x1b\r');
          e.preventDefault();
          return false;
        }

        // Steam's on-screen keyboard "Paste" button sends Ctrl+V,
        // which xterm.js would otherwise swallow and send as ^V (0x16).
        if (!localConfig.disable_ctrl_v_paste && e.type === 'keydown' && e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'v') {
          pasteFromClipboard(xterm);
          return false;
        }

        return true;
      });
      session.disposables.push({ dispose: () => xterm.attachCustomKeyEventHandler(() => true) });

      const view = xtermDiv.current?.ownerDocument.defaultView;
      if (localConfig.capture_input && view) {
        const presses = new KeyPressTracker();
        const timers = new Set<ReturnType<typeof setTimeout>>();
        const later = (fn: () => void, ms: number) => {
          const timer = setTimeout(() => { timers.delete(timer); if (session.alive) fn(); }, ms);
          timers.add(timer);
          return timer;
        };
        const emit = (key: string) => {
          const seq = keyToSequence({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, xterm.modes.applicationCursorKeysMode);
          if (seq && capturedRef.current && !shellEndedRef.current) xterm.input(seq, true);
        };

        const onKey = (ev: KeyboardEvent) => {
          if (ev.type === 'keyup') presses.up(ev.key);
          if (!isPageActive()) return;
          if (ev.key === 'F10' && ev.ctrlKey && ev.shiftKey) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            if (ev.type === 'keydown' && !ev.repeat) setCapture(!capturedRef.current);
            return;
          }
          // the on-screen keyboard's keys go through xterm as usual
          if (!capturedRef.current || keyboardVisibleRef.current || ev.isComposing) return;
          const seq = localConfig.shift_enter_sends_meta_enter && isShiftEnter(ev)
            ? '\x1b\r'
            : keyToSequence(ev, xterm.modes.applicationCursorKeysMode);
          if (seq === undefined) {
            // ordinary typing: make sure the next key lands in xterm
            if (ev.type === 'keydown' && xterm.textarea && xterm.textarea.ownerDocument.activeElement !== xterm.textarea) xterm.focus();
            return;
          }
          ev.preventDefault();
          ev.stopImmediatePropagation();
          if (ev.type === 'keydown') {
            presses.down(ev.key);
            // through onData, so the one-shot soft Ctrl/Alt still apply
            xterm.input(seq, true);
          }
        };

        let releaseTimer: ReturnType<typeof setTimeout> | undefined;
        const onGamepad = (ev: Event) => {
          const detail = (ev as CustomEvent).detail;
          const key = GAMEPAD_KEYS[detail?.button];
          if (!key || !capturedRef.current || keyboardVisibleRef.current || !isPageActive()) return;
          // Steam marks controller events synthesized from a physical keyboard as source 2
          const fromKeyboard = detail.source === 2;
          if (!capturesGamepadKey(key, fromKeyboard, localConfig.use_dpad, localConfig.gamepad_ab_keys)) return;
          ev.preventDefault();
          ev.stopImmediatePropagation();
          if (fromKeyboard) {
            if (ev.type !== 'vgp_onbuttondown') return;
            const notSentYet = presses.deferCheck(key);
            later(() => { if (notSentYet()) emit(key); }, 0);
          } else if (key === 'Escape') {
            // B sends Esc on release; held, it releases capture so B goes Back again
            if (ev.type === 'vgp_onbuttondown') {
              if (releaseTimer !== undefined) clearTimeout(releaseTimer);
              releaseTimer = later(() => { releaseTimer = undefined; setCapture(false); }, RELEASE_HOLD_MS);
            } else if (ev.type === 'vgp_onbuttonup' && releaseTimer !== undefined) {
              clearTimeout(releaseTimer);
              timers.delete(releaseTimer);
              releaseTimer = undefined;
              emit(key);
            }
          } else if (ev.type === 'vgp_onbuttondown') {
            emit(key);
          }
        };

        // tapping the terminal captures again after a release
        const onPointer = (ev: PointerEvent) => {
          if (!capturedRef.current && isPageActive() && xtermDiv.current?.contains(ev.target as Node)) setCapture(true);
        };

        view.addEventListener('keydown', onKey, true);
        view.addEventListener('keyup', onKey, true);
        view.addEventListener('pointerdown', onPointer, true);
        for (const type of STEAM_INPUT_EVENTS) view.addEventListener(type, onGamepad, true);
        session.disposables.push({
          dispose: () => {
            view.removeEventListener('keydown', onKey, true);
            view.removeEventListener('keyup', onKey, true);
            view.removeEventListener('pointerdown', onPointer, true);
            for (const type of STEAM_INPUT_EVENTS) view.removeEventListener(type, onGamepad, true);
            timers.forEach(clearTimeout);
          },
        });
      }

      const textarea = xterm.textarea;
      if (localConfig.capture_physical_keys && xterm.element && textarea) {
        // keep key events away from Steam's React handlers further up
        for (const type of ['keydown', 'keyup', 'keypress']) {
          xterm.element.addEventListener(type, (ev) => ev.stopPropagation());
        }
        // Game Mode turns physical arrows/Esc/F-keys into controller input unless the focused
        // element has a contenteditable attribute (no effect on a textarea otherwise).
        // Dropped while Ctrl is held so Ctrl+1 / Ctrl+2 still reach Steam.
        const capture = () => textarea.setAttribute('contenteditable', 'false');
        const release = () => textarea.removeAttribute('contenteditable');
        capture();
        textarea.addEventListener('keydown', (ev) => { if (ev.key === 'Control') release(); });
        textarea.addEventListener('keyup', (ev) => { if (ev.key === 'Control') capture(); });
        textarea.addEventListener('focus', capture);
        textarea.addEventListener('blur', capture);
      }

      // the size goes out before the screen replay, so the replay is drawn at this size
      io.resize(xterm.rows, xterm.cols);
      await io.connect();
      if (!session.alive) return;

      xterm.focus();
      if (localConfig.capture_input) setCapture(true);
      if (fakeInputRef.current) {
        // Steam-internal field of TextField: skip if a Steam update renamed it
        const inputBox = (fakeInputRef.current as any).m_elInput as HTMLInputElement | undefined;
        if (inputBox && inputBox.tabIndex !== -1) {
          inputBox.tabIndex = -1;
          inputBox.addEventListener("click", () => {
            setFocusToTerminal();
          })
        }
      }

      setLoaded(true);
    };

    connectIO().catch((e) => console.error('connectIO error:', e));

    return () => {
      session.alive = false;
      session.disposables.forEach((d) => d.dispose());
      xterm.dispose();
      if (xtermRef.current === xterm) {
        xtermRef.current = null;
        fitAddonRef.current = null;
      }
      setFullScreen(false);
    };
  }, [id]);

  const refocusAfterOsk = config?.refocus_after_osk ?? DEFAULT_CONFIG.refocus_after_osk;
  // The on-screen keyboard closing hands focus back to xterm while captured
  useEffect(() => {
    const visibility = keyboardManager?.IsShowingVirtualKeyboard;
    if (!visibility?.Subscribe) return;
    keyboardVisibleRef.current = Boolean(visibility.Value);
    let frame: number | undefined;
    const subscription = visibility.Subscribe((visible: boolean) => {
      const wasVisible = keyboardVisibleRef.current;
      keyboardVisibleRef.current = Boolean(visible);
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (wasVisible && !visible && refocusAfterOsk) {
        frame = requestAnimationFrame(() => {
          frame = undefined;
          if (capturedRef.current && !keyboardVisibleRef.current && isPageActive()) xtermRef.current?.focus();
        });
      }
    });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      subscription?.Unsubscribe?.();
    };
  }, [keyboardManager, id, refocusAfterOsk]);

  // Refit after React applied the padding for the current config/fullscreen state,
  // and when the window resizes (e.g. docking to an external display).
  useEffect(() => {
    if (!loaded || !config) return;
    const refit = () => {
      try {
        fitToScreen(fullScreen, config);
      } catch (e) {
        console.error(e);
      }
    };
    let frame = requestAnimationFrame(refit);
    const view = xtermDiv.current?.ownerDocument.defaultView;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refit);
    };
    view?.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      view?.removeEventListener('resize', onResize);
    };
  }, [loaded, config, fullScreen]);

  const openKeyboard = () => {
    if (config?.disable_virtual_keyboard) {
      setFocusToTerminal();
      return;
    }

    const fakeInput = fakeInputRef.current as any
    if (fakeInput?.m_elInput) {
      fakeInput.m_elInput.click()
    } else {
      fakeInput.click()
    }
  }

  const updateModifiers = (next: Modifiers) => {
    modifiersRef.current = next;
    setModifiers(next);
  };

  const toggleModifier = (key: keyof Modifiers) => {
    updateModifiers({ ...modifiersRef.current, [key]: !modifiersRef.current[key] });
    setFocusToTerminal();
  };

  const setFocusToTerminal = () => {
    setTimeout(() => {
      xtermRef.current?.focus()
    }, 100)
  }

  const startFullScreen = () => {
    if (!shellEndedRef.current) setFullScreen(true);
  }

  const closeMenu = () => {
    setMenuOpen(false);
    setFocusToTerminal();
  }

  const gamepadHandler = (evt: GamepadEvent) => {
    if (config?.use_dpad) {
      evt.preventDefault();

      let direction: 'A' | 'B' | 'C' | 'D' | undefined = undefined;
      switch (evt.detail.button) {
        case GamepadButton.DIR_UP:
          direction = 'A';
          break;
        case GamepadButton.DIR_DOWN:
          direction = 'B';
          break;
        case GamepadButton.DIR_RIGHT:
          direction = 'C';
          break;
        case GamepadButton.DIR_LEFT:
          direction = 'D';
          break;
      }

      if (direction) {
        sendArrow(direction);

        // refocus xterm
        if (config?.use_dpad && !fullScreen) {
          setTimeout(() => {
            if (xtermRef.current) {
              xtermRef.current.focus()
            }
          }, 100)
        }
      }
    }
  }

  const layoutConfig = config ?? DEFAULT_CONFIG;
  const terminalHeight = 'calc(100vh - ' + pagePadding(layoutConfig, fullScreen) + ')';

  const captureButton = config?.capture_input && shellExit === null &&
    <DialogButton style={{ minWidth: '1rem', width: 'auto', minHeight: '28px', padding: '2px 8px', fontSize: '12px', whiteSpace: 'nowrap', flexShrink: 0 }} onClick={() => setCapture(!capturedRef.current)}>
      {captured
        ? 'Input captured'
        : 'Capture input'}
    </DialogButton>;

  const keyboardButton = !config?.disable_virtual_keyboard ?
    <DialogButton style={{ minWidth: '1rem' }} onClick={openKeyboard}><FaKeyboard /></DialogButton> :
    <DialogButton style={{ minWidth: '1rem' }} onClick={setFocusToTerminal}><FaTerminal /></DialogButton>;

  // top-left, where the on-screen keyboard never covers it
  const toggleMenu = () => menuOpen ? closeMenu() : setMenuOpen(true);
  const menuButton = fullScreen
    ? <DialogButton data-testid="terminal-menu" style={{ minWidth: '1rem', width: 'auto', minHeight: '28px', padding: '2px 8px', fontSize: '12px' }} onClick={toggleMenu}><FaBars /></DialogButton>
    : <div style={{ fontSize: '1.5rem', flexShrink: 0 }}>
        <DialogButton data-testid="terminal-menu" style={{ minWidth: '1rem' }} onClick={toggleMenu}><FaBars /></DialogButton>
      </div>;

  const ModifiedTextField = TextField as any;
  return (
    <Focusable noFocusRing={true} onGamepadDirection={gamepadHandler} onCancelButton={menuOpen ? closeMenu : undefined} style={{ margin: 0, padding: 0, paddingTop: "2.5rem", color: "white", width: '100vw' }}>
      <div style={{padding: fullScreen ? "0" : "0 1rem", }}>
        <XTermCSS />
        {
          (!fullScreen) ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem'}}>
            {menuButton}
            <h1 style={{ margin: '1rem 0', whiteSpace: 'nowrap', overflowX: 'hidden', textOverflow: 'ellipsis', flexGrow: 1 }}>
              {title}
              {shellExit !== null && <span role="status" className={quickAccessControlsClasses.Label}> Shell exited ({shellExit})</span>}
            </h1>
            <Focusable style={{ fontSize: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem' }}>
              {captureButton}
              {keyboardButton}
              <DialogButton data-testid="terminal-fullscreen" style={{ minWidth: '1rem' }} onClick={startFullScreen}><FaExpand /></DialogButton>
            </Focusable>
          </div> : <Focusable style={{ display: 'flex', gap: '0.5rem' }}>
            {menuButton}
            <DialogButton style={{ minHeight: '28px', padding: '2px 8px', fontSize: '12px' }} onClick={() => setFullScreen(false)}>Exit fullscreen</DialogButton>
            {captureButton}
          </Focusable>
        }
        
        {
          config?.disable_virtual_keyboard && fullScreen ?
          <DialogButton style={{ visibility: 'hidden', zIndex: -10, position: 'absolute' }} onClick={setFocusToTerminal}></DialogButton> :
            <ModifiedTextField ref={fakeInputRef} disabled={config?.disable_virtual_keyboard ?? false} style={{ display: 'none' }} onClick={setFocusToTerminal} />
        }
        {/* the menu lies over the terminal, so opening it never resizes the terminal */}
        <div style={{ position: 'relative' }}>
          <Focusable onClick={openKeyboard} style={{boxSizing: 'content-box', overflow: 'hidden'}}>
            <div ref={xtermDiv} style={{ width: '100%', maxWidth: '100vw', margin: 0, background: '#000', padding: 0, height: terminalHeight }}></div>
          </Focusable>
          {config && menuOpen && <ExtraKeys
            drawer
            config={config}
            modifiers={modifiers}
            sendKey={sendKey}
            sendArrow={sendArrow}
            toggleModifier={toggleModifier}>
            {keyboardButton}
            {fullScreen
              ? <DialogButton style={{ minWidth: '1rem' }} onClick={() => setFullScreen(false)}><FaCompress /></DialogButton>
              : <DialogButton style={{ minWidth: '1rem' }} onClick={startFullScreen}><FaExpand /></DialogButton>}
          </ExtraKeys>}
        </div>
        {config && extraKeysShown(config, fullScreen) && <ExtraKeys
          config={config}
          modifiers={modifiers}
          sendKey={sendKey}
          sendArrow={sendArrow}
          toggleModifier={toggleModifier} />}

        {
          config?.handheld_mode &&
            <Focusable style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', paddingTop: fullScreen ? '1em' : '2em' }}>
              <div className={quickAccessControlsClasses.Text}>Reserved for Virtual Keyboard</div>
              <div className={quickAccessControlsClasses.Label}>Disable Handheld mode to remove this padding</div>
            </Focusable>
        }
      </div>
    </Focusable>
  );
};

export default Terminal;
