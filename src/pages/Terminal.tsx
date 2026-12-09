import {
  DialogButton,
  GamepadEvent,
  TextField,
  Focusable,
  GamepadButton,
  staticClasses,
} from "@decky/ui";
import { call, addEventListener, removeEventListener } from "@decky/api";
import { VFC, useRef, useState, useEffect } from "react";
import { IDisposable, Terminal as XTermTerminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import XTermCSS from "../common/xterm_css";
import { FaArrowDown, FaArrowLeft, FaArrowRight, FaArrowUp, FaChevronCircleLeft, FaExpand, FaKeyboard, FaTerminal } from "react-icons/fa";
import { IconDialogButton } from "../common/components";
import { FUNCTION_KEYS, Modifiers, SHIFT_TAB, applyModifiers, arrowKey, decodeKeySequence, isFocusReport, isShiftEnter, parseCustomKeys } from "../common/keys";
import { useTerminalId } from "../common/route";
import { setShownTerminal, clearShownTerminal } from "../common/focus";
import { Config, withDefaults } from "../common/config";
import { DEFAULT_FONT_FAMILY, buildFontFamily } from "../common/font";
import { terminalSize } from "../common/fit";
import { TerminalIO } from "../common/io";
import { openTerminalIO } from "../io";
import { cellAt, encodeWheel, isMouseEncoding, wheelArrows, wheelStep } from "../common/mouse";

const Terminal: VFC = () => {
  const id = useTerminalId() as string;
  const [loaded, setLoaded] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [shellExit, setShellExit] = useState<number | string | null>(null);
  const [openFunctionRow, setOpenFunctionRow] = useState<boolean>(false);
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

  const markShellExited = (code: number | string | undefined) => {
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
        xterm.write('\x1b[2m--- Terminal not found. Open it again from the side panel. ---\x1b[0m\r\n');
        return;
      }
      if (terminalResult.title) setTitle(terminalResult.title);
      if (terminalResult.is_completed) markShellExited(terminalResult.exitcode);

      const io = openTerminalIO(id, localConfig.io_transport, {
        onOutput: (data) => xterm.write(data),
        onGone: () => { onTerminalGone().catch((e) => console.error('get_terminal failed', e)); },
        onReconnect: () => xterm.reset(),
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

      if (localConfig.custom_wheel_handling && xtermDiv.current) {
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
              x: Math.max(1, Math.round(x) + 1), y: Math.max(1, Math.round(y) + 1),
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
      if (fakeInputRef.current) {
        const inputBox = (fakeInputRef.current as any).m_elInput as HTMLInputElement;
        if (inputBox.tabIndex !== -1) {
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

  // Refit after React applied the padding for the current config/fullscreen state.
  useEffect(() => {
    if (!loaded || !config) return;
    const frame = requestAnimationFrame(() => {
      try {
        fitToScreen(fullScreen, config);
      } catch (e) {
        console.error(e);
      }
    });
    return () => cancelAnimationFrame(frame);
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

  const getPadding = () => {
    // fullscreen leaves room for the "Exit fullscreen" button
    let amount = fullScreen ? 7 : 5;
    if (!fullScreen) {
      amount += 6;
    }

    if (config?.handheld_mode) {
      const row = 47;
      const allRows = row * 5;
      const padding = 3;

      const final = allRows + padding;

      // remove bottom bar padding
      amount -= 2.5;

      return 'calc('+amount+'em + '+final+'px)';
    }

    if (!fullScreen) {
      if (config?.extra_keys) {
        amount += 3;
      }
    }

    return amount+'em';
  };

  const ModifiedTextField = TextField as any;
  return (
    <Focusable noFocusRing={true} onGamepadDirection={gamepadHandler} style={{ margin: 0, padding: 0, paddingTop: "2.5rem", color: "white", width: '100vw' }}>
      <div style={{padding: fullScreen ? "0" : "0 1rem", }}>
        <XTermCSS />
        {
          (!fullScreen) ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem'}}>
            <h1 style={{ margin: '1rem 0', whiteSpace: 'nowrap', overflowX: 'hidden', textOverflow: 'ellipsis' }}>
              {title}
              {shellExit !== null && <span role="status" className={staticClasses.Label}> Shell exited ({shellExit}). Use Back to leave.</span>}
            </h1>
            <Focusable style={{ fontSize: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem' }}>
              {
                !config?.disable_virtual_keyboard ? 
                  <DialogButton style={{ minWidth: '1rem' }} onClick={openKeyboard}><FaKeyboard /></DialogButton> :
                  <DialogButton style={{ minWidth: '1rem' }} onClick={setFocusToTerminal}><FaTerminal /></DialogButton>
              }
              <DialogButton style={{ minWidth: '1rem' }} onClick={startFullScreen}><FaExpand /></DialogButton>
            </Focusable>
          </div> : <DialogButton style={{ minHeight: '28px', padding: '2px 8px', fontSize: '12px' }} onClick={() => setFullScreen(false)}>Exit fullscreen</DialogButton>
        }
        
        {
          config?.disable_virtual_keyboard && fullScreen ?
          <DialogButton style={{ visibility: 'hidden', zIndex: -10, position: 'absolute' }} onClick={setFocusToTerminal}></DialogButton> :
            <ModifiedTextField ref={fakeInputRef} disabled={config?.disable_virtual_keyboard ?? false} style={{ display: 'none' }} onClick={setFocusToTerminal} />
        }
        <Focusable onClick={openKeyboard} style={{boxSizing: 'content-box', overflow: 'hidden'}}>
          <div ref={xtermDiv} style={{ width: '100%', maxWidth: '100vw', margin: 0, background: '#000', padding: 0, height: "calc(100vh - "+getPadding()+")" }}></div>
        </Focusable>

        {
          (config?.extra_keys && (!fullScreen || config?.handheld_mode)) && 
            <Focusable style={{ overflowX: 'scroll', display: 'flex', gap: '1rem', padding: '.5rem', width: 'fit-content', maxWidth: 'calc(100% - 2rem)', margin: '0 auto' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem' }}>
                <IconDialogButton onClick={() => sendKey('\x1b')}>Esc</IconDialogButton>
                <IconDialogButton onClick={() => sendKey('\t')}>Tab</IconDialogButton>
                <IconDialogButton onClick={() => sendKey(SHIFT_TAB)}>&#x21e7;Tab</IconDialogButton>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem'}}>
                {
                  openFunctionRow &&
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '.25rem'}}>
                      {FUNCTION_KEYS.map((seq, idx) =>
                        <IconDialogButton key={idx} onClick={() => sendKey(seq)}>F{idx + 1}</IconDialogButton>
                      )}
                    </div>
                }

                {
                  openFunctionRow ? 
                  <IconDialogButton onClick={() => setOpenFunctionRow(false)}><FaChevronCircleLeft /></IconDialogButton> :
                  <IconDialogButton onClick={() => setOpenFunctionRow(true)}>Fn</IconDialogButton>

                }
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem'}}>
                <IconDialogButton onClick={() => sendArrow('D')}><FaArrowLeft /></IconDialogButton>
                <IconDialogButton onClick={() => sendArrow('A')}><FaArrowUp /></IconDialogButton>
                <IconDialogButton onClick={() => sendArrow('B')}><FaArrowDown /></IconDialogButton>
                <IconDialogButton onClick={() => sendArrow('C')}><FaArrowRight /></IconDialogButton>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem'}}>
                <IconDialogButton onClick={() => sendKey('\x03')}>^C</IconDialogButton>
                <IconDialogButton onClick={() => sendKey('\x04')}>^D</IconDialogButton>
                <IconDialogButton onClick={() => sendKey('\x12')}>^R</IconDialogButton>
                <IconDialogButton onClick={() => sendKey('\x1a')}>^Z</IconDialogButton>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem'}}>
                <IconDialogButton
                  onClick={() => toggleModifier('ctrl')}
                  style={modifiers.ctrl ? { background: 'white', color: 'black' } : undefined}
                >Ctrl</IconDialogButton>
                <IconDialogButton
                  onClick={() => toggleModifier('alt')}
                  style={modifiers.alt ? { background: 'white', color: 'black' } : undefined}
                >Alt</IconDialogButton>
              </div>

              {
                parseCustomKeys(config?.custom_keys).length > 0 &&
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem'}}>
                    {
                      parseCustomKeys(config?.custom_keys).map((key, idx) =>
                        <IconDialogButton
                          key={idx}
                          onClick={() => sendKey(decodeKeySequence(key.send))}
                          style={{ width: 'auto', minWidth: '50px', whiteSpace: 'nowrap' }}
                        >{key.label}</IconDialogButton>
                      )
                    }
                  </div>
              }
            </Focusable>
        }

        {
          config?.handheld_mode &&
            <Focusable style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', paddingTop: fullScreen ? '1em' : '2em' }}>
              <div className={staticClasses.Text}>Reserved for Virtual Keyboard</div>
              <div className={staticClasses.Label}>Disable Handheld mode to remove this padding</div>
            </Focusable>
        }
      </div>
    </Focusable>
  );
};

export default Terminal;
