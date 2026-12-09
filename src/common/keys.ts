export interface CustomKey {
  label: string;
  // Escaped form as entered by the user, decoded with decodeKeySequence()
  send: string;
}

export interface Modifiers {
  ctrl: boolean;
  alt: boolean;
}

const toControlChar = (char: string): string | null => {
  if (char === '?') return '\x7f';
  if (char === ' ') return '\x00';

  const code = char.toUpperCase().charCodeAt(0);
  if (code >= 0x40 && code <= 0x5f) {
    return String.fromCharCode(code - 0x40);
  }

  return null;
};

/**
 * Decode a user-entered key sequence into the bytes sent to the terminal.
 *
 * Supported notations:
 *   ^X            control character (^C, ^[, ^?)
 *   \e            escape (\x1b)
 *   \xHH, \uHHHH  hex escapes
 *   \n \r \t \\   common escapes
 *   \^            literal caret
 */
export const decodeKeySequence = (input: string): string => {
  let output = '';

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    const next = input[i + 1];

    if (char === '^' && next !== undefined) {
      const control = toControlChar(next);
      if (control !== null) {
        output += control;
        i++;
        continue;
      }
    }

    if (char === '\\' && next !== undefined) {
      switch (next) {
        case 'e': output += '\x1b'; i++; continue;
        case 'n': output += '\n'; i++; continue;
        case 'r': output += '\r'; i++; continue;
        case 't': output += '\t'; i++; continue;
        case '\\': output += '\\'; i++; continue;
        case '^': output += '^'; i++; continue;
        case 'x':
        case 'u': {
          const length = next === 'x' ? 2 : 4;
          const hex = input.slice(i + 2, i + 2 + length);
          if (hex.length === length && /^[0-9a-fA-F]+$/.test(hex)) {
            output += String.fromCharCode(parseInt(hex, 16));
            i += 1 + length;
            continue;
          }
          break;
        }
      }
    }

    output += char;
  }

  return output;
};

// xterm-256color: F1-F4 are SS3 P..S, F5-F12 are CSI n ~
export const FUNCTION_KEYS: readonly string[] = [
  '\x1bOP', '\x1bOQ', '\x1bOR', '\x1bOS',
  '\x1b[15~', '\x1b[17~', '\x1b[18~', '\x1b[19~',
  '\x1b[20~', '\x1b[21~', '\x1b[23~', '\x1b[24~',
];

export const SHIFT_TAB = '\x1b[Z';

// Focus in/out reports (DECSET 1004, vim/tmux) that xterm emits through onData;
// tapping a soft modifier blurs and refocuses xterm, so these must not consume it
export const isFocusReport = (data: string): boolean => data === '\x1b[I' || data === '\x1b[O';

// A = up, B = down, C = right, D = left, H = Home, F = End; DECCKM (application cursor mode) uses SS3 instead of CSI
export const arrowKey = (direction: 'A' | 'B' | 'C' | 'D' | 'H' | 'F', applicationCursor: boolean): string =>
  (applicationCursor ? '\x1bO' : '\x1b[') + direction;

export const applyModifiers = (data: string, modifiers: Modifiers): string => {
  // cursor/function keys take xterm's modifier parameter: 1 + 2*alt + 4*ctrl
  const param = 1 + (modifiers.alt ? 2 : 0) + (modifiers.ctrl ? 4 : 0);
  if (param > 1) {
    const letter = /^\x1b[[O]([A-DFHPQRS])$/.exec(data);
    if (letter) return `\x1b[1;${param}${letter[1]}`;
    const tilde = /^\x1b\[(\d+)~$/.exec(data);
    if (tilde) return `\x1b[${tilde[1]};${param}~`;
  }

  let result = data;

  if (modifiers.ctrl && result.length === 1) {
    result = toControlChar(result) ?? result;
  }

  if (modifiers.alt) {
    result = '\x1b' + result;
  }

  return result;
};

export const parseCustomKeys = (value: unknown): CustomKey[] => {
  if (!Array.isArray(value)) return [];

  return value.filter((key): key is CustomKey =>
    typeof key?.label === 'string' && typeof key?.send === 'string'
  );
};

type KeyLike = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>;

// Plain Shift+Enter, sent as ESC CR (Meta+Enter) when shift_enter_sends_meta_enter is on
export const isShiftEnter = (e: KeyLike): boolean =>
  e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;

const CURSOR_KEYS: Record<string, 'A' | 'B' | 'C' | 'D' | 'H' | 'F'> = {
  ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F',
};
const TILDE_KEYS: Record<string, number> = { Insert: 2, Delete: 3, PageUp: 5, PageDown: 6 };

/**
 * capture_input: the keys Steam's focus navigation would take, encoded as xterm does.
 * undefined = not a navigation key (or a modified Enter/Esc/Tab/Backspace), leave it to xterm.
 */
export const keyToSequence = (e: KeyLike, applicationCursor: boolean): string | undefined => {
  const param = 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0) + (e.metaKey ? 8 : 0);
  const letter = CURSOR_KEYS[e.key];
  if (letter) return param > 1 ? `\x1b[1;${param}${letter}` : arrowKey(letter, applicationCursor);
  const number = TILDE_KEYS[e.key];
  if (number) return param > 1 ? `\x1b[${number};${param}~` : `\x1b[${number}~`;
  if (e.ctrlKey || e.altKey || e.metaKey) return undefined;
  switch (e.key) {
    case 'Enter': return '\r';
    case 'Escape': return '\x1b';
    case 'Tab': return e.shiftKey ? SHIFT_TAB : '\t';
    case 'Backspace': return '\x7f';
  }
  return undefined;
};

// D-pad follows use_dpad and A/B follow gamepad_ab_keys; controller events Steam
// synthesized from a physical keyboard are always captured.
export const capturesGamepadKey = (key: string, fromKeyboard: boolean, dpad: boolean, ab: boolean): boolean =>
  fromKeyboard || (key.startsWith('Arrow') ? dpad : ab);

// One physical key press can arrive both as a DOM keydown and as a keyboard-sourced
// controller event, in either order; the DOM event wins so it is sent once.
export class KeyPressTracker {
  private counts = new Map<string, number>();
  private held = new Set<string>();

  down(key: string) {
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    this.held.add(key);
  }

  up(key: string) {
    this.held.delete(key);
  }

  // On the controller event; run the result a tick later: true = no DOM keydown covered it
  deferCheck(key: string): () => boolean {
    if (this.held.has(key)) return () => false;
    const count = this.counts.get(key) ?? 0;
    return () => !this.held.has(key) && (this.counts.get(key) ?? 0) === count;
  }
}
