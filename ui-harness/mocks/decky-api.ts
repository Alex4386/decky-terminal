// Browser stand-in for @decky/api: an in-memory backend for the RPCs main.py
// exposes, Decky events, and recorded toasts. Output is fixed so screenshots
// are deterministic.

export interface FakeTerminal {
  id: string;
  title?: string;
  is_started: boolean;
  is_completed: boolean;
  exitcode?: number;
  external?: boolean;
  persistent?: boolean;
}

// What tests read back through window.__harness
export const harness = {
  ready: false,
  calls: [] as [string, ...unknown[]][],
  toasts: [] as Record<string, unknown>[],
  navigations: [] as unknown[][],
  routes: [] as string[],
};

export const backend = {
  config: {} as Record<string, unknown>,
  terminals: [] as FakeTerminal[],
  shells: ['/bin/bash', '/usr/bin/zsh', '/usr/bin/fish'],
  fonts: ['DejaVu Sans Mono', 'Hack', 'Noto Sans Mono'],
  // routes that reject, as if the backend raised
  failing: [] as string[],
  // routes that never answer, as if the backend didn't start
  hanging: [] as string[],
};

const ESC = '\x1b';
const PROMPT = `${ESC}[1;32mdeck@steamdeck${ESC}[0m:${ESC}[1;34m~${ESC}[0m$ `;
// visible width 30: "│ CPU " + 16 bar cells + " " + 5-wide value + " │"
const meter = (label: string, color: number, filled: number, value: string) =>
  `│ ${label} ${ESC}[${color}m${'█'.repeat(filled)}${ESC}[0;2m${'░'.repeat(16 - filled)}${ESC}[0m ${value.padStart(5)} │`;
// colored ls, Korean + emoji (wide cells), and a box-drawing TUI
export const SAMPLE_SCREEN = [
  `${PROMPT}ls --color`,
  `${ESC}[1;34mDesktop${ESC}[0m  ${ESC}[1;34mGames${ESC}[0m  ${ESC}[1;32mbuild.sh${ESC}[0m  notes.txt  ${ESC}[1;36msteam -> .local/share/Steam${ESC}[0m`,
  `${PROMPT}echo "안녕하세요, Steam Deck 🎮"`,
  `안녕하세요, Steam Deck 🎮`,
  `${PROMPT}./status`,
  `┌─ Decky Terminal ${'─'.repeat(11)}┐`,
  meter('CPU', 32, 10, '62%'),
  meter('MEM', 33, 6, '3.1G'),
  meter('BAT', 31, 3, '18%'),
  `└${'─'.repeat(28)}┘`,
  `${ESC}[7m tui done ${ESC}[0m`,
  PROMPT,
].join('\r\n');

const listeners = new Map<string, Set<(...args: any[]) => any>>();

export const emit = (event: string, ...args: unknown[]) => {
  for (const listener of listeners.get(event) ?? []) listener(...args);
};

export const addEventListener = <Args extends any[] = []>(event: string, listener: (...args: Args) => any) => {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(listener);
  return listener;
};

export const removeEventListener = <Args extends any[] = []>(event: string, listener: (...args: Args) => any) => {
  listeners.get(event)?.delete(listener);
};

const find = (id: unknown) => backend.terminals.find((t) => t.id === id);
const serialize = ({ id: _id, ...rest }: FakeTerminal) => ({ ...rest });
// backend events arrive after the call that triggered them returns
const later = (fn: () => void) => setTimeout(fn, 0);

// Same as DeckyTerminal._add_extra_keys_profiles: once, Default for every config, plus
// Migrated (made active) for a config from before profiles that has extra-keys settings
const addExtraKeysProfiles = (config: Record<string, unknown>) => {
  if ('extra_keys_profiles' in config) return;
  const profiles: { name: string; keys: unknown[] }[] = [{ name: 'Default', keys: ['esc', 'tab', 'ctrl', 'alt', 'left', 'up', 'down', 'right'] }];
  let active = 0;
  if (['extra_keys', 'extra_keys_tab', 'extra_keys_nano', 'custom_keys'].some((k) => k in config)) {
    const custom = Array.isArray(config.custom_keys)
      ? config.custom_keys.filter((k) => typeof k?.label === 'string' && typeof k?.send === 'string') : [];
    profiles.push({
      name: 'Migrated',
      keys: [
        'esc', ...(config.extra_keys_tab === false ? [] : ['tab', 'shift+tab']),
        'fn', 'left', 'up', 'down', 'right', 'ctrl+c', 'ctrl+d', 'ctrl+r', 'ctrl+z',
        ...(config.extra_keys_nano === true ? ['ctrl+o', 'ctrl+x'] : []), 'ctrl', 'alt', ...custom,
      ],
    });
    active = 1;
  }
  config.extra_keys_profiles = profiles;
  config.extra_keys_profile = active;
};

const ROUTES: Record<string, (...args: any[]) => unknown> = {
  get_config: () => { addExtraKeysProfiles(backend.config); return structuredClone(backend.config); },
  append_config: (patch: Record<string, unknown>) => { Object.assign(backend.config, patch); return true; },
  reset_config: () => { backend.config = {}; return true; },
  get_shells: () => [...backend.shells],
  get_fonts: () => [...backend.fonts],
  get_terminals: () => backend.terminals.map((t) => ({ ...serialize(t), id: t.id })),
  get_terminal: (id: string) => { const t = find(id); return t ? serialize(t) : null; },
  create_terminal: () => {
    const id = `term-${backend.terminals.length + 1}`;
    backend.terminals.push({ id, is_started: true, is_completed: false });
    return id;
  },
  remove_terminal: (id: string) => { backend.terminals = backend.terminals.filter((t) => t.id !== id); return true; },
  subscribe_terminal: (id: string) => Boolean(find(id)),
  unsubscribe_terminal: (id: string) => Boolean(find(id)),
  send_terminal_buffer: (id: string) => {
    if (find(id)) later(() => emit(`terminal_output#${id}`, SAMPLE_SCREEN));
    return true;
  },
  send_terminal_input: (id: string, data: string) => {
    const t = find(id);
    if (!t || t.is_completed) return false;
    // echo like a cooked tty: printable text back, Enter starts a new prompt
    if (!/[\x00-\x0c\x0e-\x1f\x7f]/.test(data)) later(() => emit(`terminal_output#${id}`, data.replace(/\r/g, `\r\n${PROMPT}`)));
    return true;
  },
  send_terminal_binary: (id: string) => Boolean(find(id)),
  change_terminal_window_size: (id: string) => Boolean(find(id)),
};

export const call = async <Args extends any[] = [], Return = void>(route: string, ...args: Args): Promise<Return> => {
  harness.calls.push([route, ...args]);
  const handler = ROUTES[route];
  // an unknown route fails loudly, like a typo against the real backend
  if (!handler) throw new Error(`fake backend: no route ${route}`);
  if (backend.failing.includes(route)) throw new Error(`fake backend: ${route} failed`);
  if (backend.hanging.includes(route)) return new Promise<Return>(() => {});
  return handler(...args) as Return;
};

export const callable = <Args extends any[] = [], Return = void>(route: string) =>
  (...args: Args) => call<Args, Return>(route, ...args);

export const toaster = {
  toast: ({ icon: _icon, ...toast }: Record<string, unknown>) => { harness.toasts.push(toast); },
};

export const routerHook = {
  addRoute: (path: string) => { harness.routes.push(path); },
  removeRoute: (path: string) => { harness.routes = harness.routes.filter((r) => r !== path); },
};
