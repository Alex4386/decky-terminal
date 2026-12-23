import { ConfirmModal, DialogButton, DialogControlsSection, DialogControlsSectionHeader, DialogHeader, Focusable, ModalRoot, TextField, showModal } from "@decky/ui";
import { FC, useEffect, useRef, useState } from "react";
import { FaBackspace } from "react-icons/fa";
import { IconDialogButton } from "./components";
import { KeyCap, keyCapStyle } from "./extra_keys";
import { KEYBOARD_ROWS, ProfileKey, composeKeyId, keyIdFromEvent, keyLabel, keysOf, sequenceLabel } from "./keys";

// longest gap between a physical key press and the gamepad press Steam makes of it
const PAIR_MS = 80;
const latched = { background: 'white', color: 'black' };
const row = { display: 'flex', gap: '4px', marginBottom: '4px' } as const;
// Steam's dialog is 660px wide: the keys share each row, the named ones a little wider
const cap = (id: string) => ({ flex: id.length > 1 && !/^(ctrl\+|alt\+)?(f\d+|.)$/.test(id) ? '1.5 1 0' : '1 1 0', minWidth: 0, padding: '10px 0', fontSize: '14px' });

// On-screen keys with one-shot Shift/Ctrl/Alt; typing on a physical or Steam's keyboard presses
// that key too, unless focus is on something outside the keyboard (a text field, OK, Cancel)
const Keyboard: FC<{ onKey: (keyId: string) => void; withFn?: boolean }> = ({ onKey, withFn }) => {
  const [mods, setMods] = useState({ shift: false, ctrl: false, alt: false });
  const root = useRef<HTMLDivElement>(null);
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;

  // Steam also turns a physical Enter into an A press on the focused key, before or after the
  // keydown: an on-screen press waits a moment, and is dropped when a typed key comes with it
  const typedAt = useRef(-Infinity);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; commit: () => void } | null>(null);
  const clearMods = () => setMods({ shift: false, ctrl: false, alt: false });
  const type = (keyId: string) => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    typedAt.current = performance.now();
    clearMods();
    onKeyRef.current(keyId);
  };
  const press = (keyId: string) => {
    if (performance.now() - typedAt.current < PAIR_MS) return;
    if (pending.current) {
      clearTimeout(pending.current.timer);
      pending.current.commit();
    }
    // now, not with the key: Shift for the next key can be pressed before this one is sent
    clearMods();
    const run = () => { pending.current = null; onKeyRef.current(keyId); };
    pending.current = { timer: setTimeout(run, PAIR_MS), commit: run };
  };

  useEffect(() => {
    const doc = root.current?.ownerDocument;
    const view = doc?.defaultView;
    if (!doc || !view) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Esc is B in Game Mode: it closes the dialog
      if (e.key === 'Escape') return;
      const focused = doc.activeElement;
      if (focused && !root.current?.contains(focused) && focused.matches('input, textarea, button, [role="button"]')
        && root.current?.closest('[role="dialog"], .DialogContent')?.contains(focused)) return;
      const id = keyIdFromEvent(e);
      if (id === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      type(id);
    };
    view.addEventListener('keydown', onKeyDown, true);
    return () => {
      view.removeEventListener('keydown', onKeyDown, true);
      if (pending.current) clearTimeout(pending.current.timer);
    };
  }, []);

  const modifier = (mod: keyof typeof mods, label: string) =>
    <IconDialogButton style={{ ...cap(mod), ...(mods[mod] ? latched : {}) }} onClick={() => setMods({ ...mods, [mod]: !mods[mod] })}>{label}</IconDialogButton>;

  return (
    <div ref={root} data-testid="keyboard">
      {KEYBOARD_ROWS.map((keys, r) =>
        <Focusable key={r} flow-children="horizontal" style={row}>
          {r === 4 && modifier('shift', 'Shift')}
          {r === 5 && modifier('ctrl', 'Ctrl')}
          {r === 5 && modifier('alt', 'Alt')}
          {keys.filter(([id]) => withFn || id !== 'fn').map((key) => {
            const id = composeKeyId(key, mods);
            return <IconDialogButton key={key[0]} {...{ autoFocus: key[0] === 'esc' }} style={cap(key[0])} onClick={() => press(id)}><KeyCap keyId={id} /></IconDialogButton>;
          })}
        </Focusable>
      )}
    </div>
  );
};

interface Props {
  title: string;
  // the key being edited
  initial?: ProfileKey;
  onPick: (key: ProfileKey) => void;
  closeModal?: () => void;
}

// A custom key: the keys it sends, and its label
const CustomKeyEditor: FC<Props> = ({ title, initial, onPick, closeModal }) => {
  const [keys, setKeys] = useState<string[]>(() => initial === undefined ? [] : keysOf(initial));
  const [label, setLabel] = useState(initial !== undefined && typeof initial !== 'string' ? initial.label : '');

  return (
    <ConfirmModal
      strTitle={title}
      strOKButtonText="Save"
      bOKDisabled={keys.length === 0}
      closeModal={closeModal}
      onOK={() => {
        if (keys.length === 0) return;
        onPick({ label: label.trim() || sequenceLabel(keys), keys });
      }}>
      <Focusable flow-children="horizontal" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.5rem' }}>
        <div data-testid="sequence" style={{ flex: '1 1 0', minWidth: 0, minHeight: '40px', boxSizing: 'border-box', padding: '.5rem 1rem', background: 'rgba(255, 255, 255, .1)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.25rem 1rem' }}>
          {keys.map((id, i) => <span key={i}><KeyCap keyId={id} /></span>)}
        </div>
        <IconDialogButton aria-label="Remove Last Key" disabled={keys.length === 0} onClick={() => setKeys(keys.slice(0, -1))}><FaBackspace /></IconDialogButton>
      </Focusable>
      <Keyboard onKey={(id) => setKeys((prev) => [...prev, id])} />
      <TextField label="Label" value={label} placeholder={sequenceLabel(keys)} onChange={(e) => setLabel(e.target.value)} />
    </ConfirmModal>
  );
};

// One key from the keyboard, a sticky Ctrl/Alt, or on to a custom key
const KeyPicker: FC<Props> = ({ title, initial, onPick, closeModal }) => {
  const picked = useRef(false);
  const pick = (keyId: string) => {
    if (picked.current) return;
    picked.current = true;
    onPick(keyId);
    closeModal?.();
  };

  return (
    <ModalRoot bAllowFullSize closeModal={closeModal} onCancel={closeModal}>
      <DialogHeader>{title}</DialogHeader>
      <DialogControlsSection><Keyboard withFn onKey={pick} /></DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>Sticky Keys</DialogControlsSectionHeader>
        <Focusable flow-children="horizontal" style={row}>
          {['ctrl', 'alt'].map((id) =>
            <IconDialogButton key={id} style={keyCapStyle} onClick={() => pick(id)}><KeyCap keyId={id} /></IconDialogButton>)}
        </Focusable>
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogButton onClick={() => {
          closeModal?.();
          showModal(<CustomKeyEditor title="Custom Key" initial={initial} onPick={onPick} />);
        }}>Custom Key</DialogButton>
      </DialogControlsSection>
    </ModalRoot>
  );
};

export const addKey = (onPick: Props['onPick']) => showModal(<KeyPicker title="Add Key" onPick={onPick} />);

export const editKey = (key: ProfileKey, onPick: Props['onPick']) => showModal(typeof key === 'string'
  ? <KeyPicker title={`Edit ${keyLabel(key)}`} initial={key} onPick={onPick} />
  : <CustomKeyEditor title="Custom Key" initial={key} onPick={onPick} />);
