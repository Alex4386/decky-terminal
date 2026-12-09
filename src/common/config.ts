// type-only: node --test can't resolve the extensionless runtime import
import type { CustomKey } from './keys';

// 'websocket' keeps keystrokes and output out of Decky's logs; 'decky' uses call()/events.
export const IO_TRANSPORTS = ['websocket', 'decky'] as const;
export type IoTransport = typeof IO_TRANSPORTS[number];
export const EXTRA_KEYS_POSITIONS = ['bottom', 'left', 'right'] as const;
export type ExtraKeysPosition = typeof EXTRA_KEYS_POSITIONS[number];
export const EXTRA_KEYS_LAYOUTS = ['row', 'grid'] as const;
export type ExtraKeysLayout = typeof EXTRA_KEYS_LAYOUTS[number];

// Mirrors config.json, read by the backend with config.get(key, default).
export interface Config {
  __version__: number;
  default_shell: string; // "" = backend picks the login shell
  login_shell: boolean;
  clean_environment: boolean;
  font_family: string;
  font_size: number | null; // null = xterm default
  scrollback: number;
  unicode11_widths: boolean;
  use_dpad: boolean;
  disable_virtual_keyboard: boolean;
  handheld_mode: boolean;
  extra_keys: boolean;
  extra_keys_position: ExtraKeysPosition;
  extra_keys_layout: ExtraKeysLayout;
  extra_keys_tab: boolean;
  extra_keys_nano: boolean;
  custom_keys: CustomKey[];
  disable_ctrl_v_paste: boolean;
  open_terminal_on_create: boolean;
  use_display: boolean;
  shift_enter_sends_meta_enter: boolean;
  capture_physical_keys: boolean;
  io_transport: IoTransport;
  bell_notifications: boolean;
  custom_wheel_handling: boolean;
  refocus_after_osk: boolean;
  capture_input: boolean;
  gamepad_ab_keys: boolean;
  persistent_sessions: boolean;
  external_api: boolean;
}

export const DEFAULT_CONFIG: Config = {
  __version__: 1,
  default_shell: '',
  login_shell: true,
  clean_environment: true,
  font_family: '',
  font_size: null,
  scrollback: 5000,
  unicode11_widths: true,
  use_dpad: false,
  disable_virtual_keyboard: false,
  handheld_mode: false,
  extra_keys: false,
  extra_keys_position: 'bottom',
  extra_keys_layout: 'row',
  extra_keys_tab: true,
  extra_keys_nano: false,
  custom_keys: [],
  disable_ctrl_v_paste: false,
  open_terminal_on_create: true,
  use_display: false,
  shift_enter_sends_meta_enter: false,
  capture_physical_keys: true,
  io_transport: 'websocket',
  bell_notifications: true,
  custom_wheel_handling: true,
  refocus_after_osk: true,
  capture_input: false,
  gamepad_ab_keys: false,
  persistent_sessions: false,
  external_api: false,
};

// Shown in the settings "Experimental" section; must default to off.
export const EXPERIMENTAL_KEYS: ReadonlyArray<keyof Config> = ['use_display', 'capture_input', 'gamepad_ab_keys', 'persistent_sessions', 'external_api'];

// Positive integer, or null for anything else ("", "abc", 0, NaN).
export const parsePositiveInt = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Fill in defaults and drop values of the wrong type, so a hand-edited or old config.json can't break the UI.
export const withDefaults = (raw: unknown): Config => {
  const src: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const config: Record<string, unknown> = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    if (typeof src[key] === typeof config[key]) config[key] = src[key];
  }
  if (!IO_TRANSPORTS.includes(config.io_transport as IoTransport)) config.io_transport = DEFAULT_CONFIG.io_transport;
  if (!EXTRA_KEYS_POSITIONS.includes(config.extra_keys_position as ExtraKeysPosition)) config.extra_keys_position = DEFAULT_CONFIG.extra_keys_position;
  if (!EXTRA_KEYS_LAYOUTS.includes(config.extra_keys_layout as ExtraKeysLayout)) config.extra_keys_layout = DEFAULT_CONFIG.extra_keys_layout;
  config.font_size = parsePositiveInt(src.font_size);
  config.scrollback = parsePositiveInt(src.scrollback) ?? DEFAULT_CONFIG.scrollback;
  // same check as parseCustomKeys() in keys.ts
  config.custom_keys = Array.isArray(src.custom_keys)
    ? src.custom_keys.filter((k) => typeof k?.label === 'string' && typeof k?.send === 'string')
    : [];
  return config as unknown as Config;
};
