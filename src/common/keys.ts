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

// EXTRA-KEYS PROFILES ==================================

// A key is an id from the virtual keyboard ("esc", "up", "ctrl+c", "|", "ctrl" ...)
// a custom key that sends several of them, or a key entered as a sequence before profiles existed.
export interface SequenceKey {
  label: string;
  keys: string[];
}

export type ProfileKey = string | SequenceKey | CustomKey;

export interface KeyProfile {
  name: string;
  keys: ProfileKey[];
}

export type Arrow = 'A' | 'B' | 'C' | 'D' | 'H' | 'F';

export type ResolvedKey =
  | { kind: 'send'; data: string }
  | { kind: 'cursor'; direction: Arrow; ctrl: boolean; alt: boolean }
  | { kind: 'sequence'; keys: string[] }
  | { kind: 'modifier'; modifier: 'ctrl' | 'alt' }
  | { kind: 'fn' };

const NAMED: Record<string, { label: string; send?: string; cursor?: Arrow }> = {
  esc: { label: 'Esc', send: '\x1b' },
  tab: { label: 'Tab', send: '\t' },
  enter: { label: 'Enter', send: '\r' },
  backspace: { label: 'Bksp', send: '\x7f' },
  space: { label: 'Space', send: ' ' },
  insert: { label: 'Ins', send: '\x1b[2~' },
  delete: { label: 'Del', send: '\x1b[3~' },
  pgup: { label: 'PgUp', send: '\x1b[5~' },
  pgdn: { label: 'PgDn', send: '\x1b[6~' },
  up: { label: '↑', cursor: 'A' },
  down: { label: '↓', cursor: 'B' },
  right: { label: '→', cursor: 'C' },
  left: { label: '←', cursor: 'D' },
  home: { label: 'Home', cursor: 'H' },
  end: { label: 'End', cursor: 'F' },
};

const parse = (id: string) => {
  let rest = id;
  let ctrl = false;
  let alt = false;
  let shift = false;
  // a lone "+" is a character, "ctrl++" is Ctrl with "+"
  for (;;) {
    if (rest.length > 5 && rest.startsWith('ctrl+')) { ctrl = true; rest = rest.slice(5); continue; }
    if (rest.length > 4 && rest.startsWith('alt+')) { alt = true; rest = rest.slice(4); continue; }
    if (rest.length > 6 && rest.startsWith('shift+')) { shift = true; rest = rest.slice(6); continue; }
    break;
  }
  return { ctrl, alt, shift, base: rest };
};

const isFunctionKey = (base: string) => /^f([1-9]|1[0-2])$/.test(base);

// Whether Ctrl changes what a key sends (^C, Ctrl+arrow); Ctrl+1 or Ctrl+Enter would send the plain key
const ctrlApplies = (base: string): boolean =>
  Boolean(NAMED[base]?.cursor) || isFunctionKey(base) || ['insert', 'delete', 'pgup', 'pgdn', 'space'].includes(base)
  || ([...base].length === 1 && toControlChar(base) !== null);

export const isValidKeyId = (id: string): boolean => {
  if (id === 'ctrl' || id === 'alt' || id === 'fn') return true;
  const { ctrl, shift, base } = parse(id);
  if (shift && base !== 'tab') return false;
  if (ctrl && (shift || !ctrlApplies(base))) return false;
  return base in NAMED || isFunctionKey(base) || [...base].length === 1;
};

export const keyLabel = (key: ProfileKey): string => {
  if (typeof key !== 'string') return key.label;
  if (key === 'ctrl') return 'Ctrl';
  if (key === 'alt') return 'Alt';
  if (key === 'fn') return 'Fn';
  const { ctrl, alt, shift, base } = parse(key);
  const name = NAMED[base]?.label ?? (isFunctionKey(base) ? base.toUpperCase() : base);
  // ^C and M-x, as terminals and Emacs write them
  return (alt ? 'M-' : '') + (ctrl ? '^' : '') + (shift ? '⇧' : '') + (ctrl && name.length === 1 ? name.toUpperCase() : name);
};

const mod = (seq: string, ctrl: boolean, alt: boolean) => applyModifiers(seq, { ctrl, alt });

export const resolveKey = (key: ProfileKey): ResolvedKey => {
  if (typeof key !== 'string') {
    return 'keys' in key ? { kind: 'sequence', keys: key.keys } : { kind: 'send', data: decodeKeySequence(key.send) };
  }
  if (key === 'ctrl' || key === 'alt') return { kind: 'modifier', modifier: key };
  if (key === 'fn') return { kind: 'fn' };
  const { ctrl, alt, shift, base } = parse(key);
  if (shift && base === 'tab') return { kind: 'send', data: mod(SHIFT_TAB, ctrl, alt) };
  const named = NAMED[base];
  if (named?.cursor) return { kind: 'cursor', direction: named.cursor, ctrl, alt };
  if (named?.send !== undefined) return { kind: 'send', data: mod(named.send, ctrl, alt) };
  if (isFunctionKey(base)) return { kind: 'send', data: mod(FUNCTION_KEYS[Number(base.slice(1)) - 1], ctrl, alt) };
  return { kind: 'send', data: mod(base, ctrl, alt) };
};

// Keys a custom key can be made of: everything but the sticky modifiers and Fn, which send nothing
const isSendingKeyId = (id: unknown): id is string =>
  typeof id === 'string' && isValidKeyId(id) && !['ctrl', 'alt', 'fn'].includes(id);

// What a custom key sends; cursor keys follow the terminal's cursor mode when it is pressed
export const sequenceData = (keys: string[], applicationCursor: boolean): string =>
  keys.map((id) => {
    const key = resolveKey(id);
    if (key.kind === 'cursor') return applyModifiers(arrowKey(key.direction, applicationCursor), key);
    return key.kind === 'send' ? key.data : '';
  }).join('');

// The label of a custom key left unnamed: ":wq Enter", "^X ^C"
export const sequenceLabel = (keys: string[]): string =>
  keys.map(keyLabel).reduce((text, label, i, all) =>
    text + (i > 0 && (label.length > 1 || all[i - 1].length > 1) ? ' ' : '') + label, '');

const CONTROL_KEYS: Record<string, string> = { '\x1b': 'esc', '\t': 'tab', '\r': 'enter', '\x7f': 'backspace', ' ': 'space', '\x00': 'ctrl+space' };

// The keys a profile key is made of, to edit it as a custom key; one entered as a sequence
// becomes one key per character and sends the same bytes
export const keysOf = (key: ProfileKey): string[] => {
  if (typeof key === 'string') return isSendingKeyId(key) ? [key] : [];
  if ('keys' in key) return [...key.keys];
  return [...decodeKeySequence(key.send)].map((char) =>
    CONTROL_KEYS[char] ?? (char < ' ' ? 'ctrl+' + String.fromCharCode(char.charCodeAt(0) + 0x40).toLowerCase() : char));
};

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>;
const EVENT_KEYS: Record<string, string> = {
  Tab: 'tab', Enter: 'enter', Backspace: 'backspace', Insert: 'insert', Delete: 'delete',
  PageUp: 'pgup', PageDown: 'pgdn', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Home: 'home', End: 'end', ' ': 'space',
};

// A key typed on a physical or Steam's on-screen keyboard, as a key id; undefined for modifiers alone
export const keyIdFromEvent = (e: KeyEventLike): string | undefined => {
  let base = EVENT_KEYS[e.key] ?? (/^F([1-9]|1[0-2])$/.test(e.key) ? e.key.toLowerCase() : undefined);
  if (base === undefined && [...e.key].length === 1) base = e.ctrlKey ? e.key.toLowerCase() : e.key;
  if (base === undefined) return undefined;
  const shift = e.shiftKey && base === 'tab';
  const ctrl = e.ctrlKey && !shift && ctrlApplies(base);
  return (ctrl ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (shift ? 'shift+' : '') + base;
};

// Rows of the virtual keyboard keys are picked from: [id, shifted id]
export const KEYBOARD_ROWS: readonly (readonly [string, string?])[][] = [
  [['esc'], ...Array.from({ length: 12 }, (_, i) => [`f${i + 1}`] as [string]), ['fn']],
  [['`', '~'], ['1', '!'], ['2', '@'], ['3', '#'], ['4', '$'], ['5', '%'], ['6', '^'], ['7', '&'], ['8', '*'], ['9', '('], ['0', ')'], ['-', '_'], ['=', '+'], ['backspace']],
  [['tab', 'shift+tab'], ['q', 'Q'], ['w', 'W'], ['e', 'E'], ['r', 'R'], ['t', 'T'], ['y', 'Y'], ['u', 'U'], ['i', 'I'], ['o', 'O'], ['p', 'P'], ['[', '{'], [']', '}'], ['\\', '|']],
  [['a', 'A'], ['s', 'S'], ['d', 'D'], ['f', 'F'], ['g', 'G'], ['h', 'H'], ['j', 'J'], ['k', 'K'], ['l', 'L'], [';', ':'], ["'", '"'], ['enter']],
  [['z', 'Z'], ['x', 'X'], ['c', 'C'], ['v', 'V'], ['b', 'B'], ['n', 'N'], ['m', 'M'], [',', '<'], ['.', '>'], ['/', '?'], ['space']],
  [['insert'], ['delete'], ['home'], ['end'], ['pgup'], ['pgdn'], ['left'], ['up'], ['down'], ['right']],
];

// The key id a virtual-keyboard key adds with the picker's Shift/Ctrl/Alt
export const composeKeyId = (key: readonly [string, string?], mods: { shift: boolean; ctrl: boolean; alt: boolean }): string => {
  const base = mods.shift && key[1] ? key[1] : key[0];
  if (base === 'fn') return base;
  if (base.startsWith('shift+')) return (mods.alt ? 'alt+' : '') + base;
  const ctrl = mods.ctrl && ctrlApplies(base);
  return (ctrl ? 'ctrl+' : '') + (mods.alt ? 'alt+' : '') + (ctrl ? base.toLowerCase() : base);
};

const isProfileKey = (k: unknown): k is ProfileKey => {
  if (typeof k === 'string') return isValidKeyId(k);
  const key = k as Partial<SequenceKey & CustomKey> | null;
  if (typeof key?.label !== 'string') return false;
  return Array.isArray(key.keys) ? key.keys.length > 0 && key.keys.every(isSendingKeyId) : typeof key.send === 'string';
};

// The Default profile: the keys Steam's on-screen keyboard has none of. The backend writes it,
// and a Migrated profile for configs from before profiles, on the first load after the update.
export const DEFAULT_PROFILE: KeyProfile = { name: 'Default', keys: ['esc', 'tab', 'ctrl', 'alt', 'left', 'up', 'down', 'right'] };

// Valid profiles from config.json, else the Default profile
export const readProfiles = (src: Record<string, unknown>): KeyProfile[] => {
  const raw = Array.isArray(src.extra_keys_profiles) ? src.extra_keys_profiles : [];
  const profiles = raw
    .filter((p): p is KeyProfile => typeof p?.name === 'string' && Array.isArray(p?.keys))
    .map((p) => ({ name: p.name, keys: p.keys.filter(isProfileKey) }));
  return profiles.length > 0 ? profiles : [{ ...DEFAULT_PROFILE, keys: [...DEFAULT_PROFILE.keys] }];
};

export const nextProfileName = (profiles: KeyProfile[]): string => {
  for (let n = profiles.length + 1; ; n++) {
    const name = `Profile ${n}`;
    if (!profiles.some((p) => p.name === name)) return name;
  }
};

export const moveKey = <T,>(keys: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= keys.length || from === to) return keys;
  const next = [...keys];
  const [key] = next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
};

export const activeProfile = (config: { extra_keys_profile: number } & Record<string, unknown>): KeyProfile => {
  const profiles = readProfiles(config);
  return profiles[config.extra_keys_profile] ?? profiles[0];
};

// GAMEPAD (keyboard hidden) ============================
// Steam's GamepadButton numbers; the enum lives in @decky/ui, which node --test can't load
export const PAD = { A: 1, B: 2, X: 3, Y: 4, L1: 5, R1: 6, L2: 7, R2: 8, VIEW: 13, MENU: 14 } as const;

// X and Y on their own: Backspace and Space
export const faceButtonSequence = (button: number): string | undefined =>
  button === PAD.X ? '\x7f' : button === PAD.Y ? ' ' : undefined;

// With View held: A/B answer y/n prompts, X is ^C, L1/R1 Home/End, L2/R2 word left/right (Alt+arrow)
export const viewLayerSequence = (button: number, applicationCursor: boolean): string | undefined => {
  switch (button) {
    case PAD.A: return 'y';
    case PAD.B: return 'n';
    case PAD.X: return '\x03';
    case PAD.L1: return arrowKey('H', applicationCursor);
    case PAD.R1: return arrowKey('F', applicationCursor);
    case PAD.L2: return applyModifiers(arrowKey('D', applicationCursor), { ctrl: false, alt: true });
    case PAD.R2: return applyModifiers(arrowKey('C', applicationCursor), { ctrl: false, alt: true });
  }
  return undefined;
};
