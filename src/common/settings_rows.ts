// Pure data (type-only imports), so node --test can check it without React or @decky.
import type { Config } from './config';

type BoolKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config];

export const SETTINGS_GROUPS = [
    { id: 'shell', title: 'Shell' },
    { id: 'appearance', title: 'Appearance' },
    { id: 'input', title: 'Input' },
    { id: 'extra_keys', title: 'Extra Keys' },
    { id: 'behavior', title: 'Behavior' },
    { id: 'advanced', title: 'Advanced' },
    { id: 'experimental', title: 'Experimental' },
] as const;
export type SettingsGroup = typeof SETTINGS_GROUPS[number]['id'];

export type Row = { label: string; description: string; group: SettingsGroup } & (
    | { kind: 'toggle'; key: BoolKey }
    | { kind: 'shell'; key: 'default_shell' }
    | { kind: 'text'; key: 'font_family' }
    | { kind: 'number'; key: 'font_size' | 'scrollback' }
    | { kind: 'select'; key: 'io_transport' | 'extra_keys_position' | 'extra_keys_layout'; options: { label: string; data: string }[] }
);

export const ROWS: Row[] = [
    { group: 'shell', kind: 'shell', key: 'default_shell', label: 'Default Shell', description: 'Change the default shell of the terminal' },
    { group: 'shell', kind: 'toggle', key: 'login_shell', label: 'Login Shell', description: 'Start the shell as a login shell' },
    { group: 'shell', kind: 'toggle', key: 'clean_environment', label: 'Clean Environment', description: "Start the shell with your user's environment" },

    { group: 'appearance', kind: 'text', key: 'font_family', label: 'Font Family', description: 'Change the font of the terminal' },
    { group: 'appearance', kind: 'number', key: 'font_size', label: 'Font Size', description: 'Change the font size of the terminal' },
    { group: 'appearance', kind: 'number', key: 'scrollback', label: 'Scrollback', description: 'Change the number of lines kept in the scrollback' },
    { group: 'appearance', kind: 'toggle', key: 'unicode11_widths', label: 'Unicode 11 Widths', description: 'Use Unicode 11 widths for emoji and wide symbols' },

    { group: 'input', kind: 'toggle', key: 'use_dpad', label: 'DPad Arrowkeys', description: 'Use DPads as arrow key in terminal' },
    { group: 'input', kind: 'toggle', key: 'disable_virtual_keyboard', label: 'Disable Virtual Keyboard', description: "Use if you don't want virtual keyboard to popup when terminal is clicked or keyboard button is pressed" },
    { group: 'input', kind: 'toggle', key: 'capture_physical_keys', label: 'Capture Physical Keys', description: 'Send arrows, Esc and F-keys of a physical keyboard to the terminal' },
    { group: 'input', kind: 'toggle', key: 'shift_enter_sends_meta_enter', label: 'Shift+Enter Sends Meta+Enter', description: 'Send Meta+Enter to the terminal on Shift+Enter' },
    { group: 'input', kind: 'toggle', key: 'disable_ctrl_v_paste', label: 'Send Ctrl+V to Terminal', description: 'Send ^V to the terminal instead of pasting (disables Paste button on virtual keyboard)' },
    { group: 'input', kind: 'toggle', key: 'custom_wheel_handling', label: 'Mouse Wheel Handling', description: 'Send the mouse wheel to terminal applications' },
    { group: 'input', kind: 'toggle', key: 'refocus_after_osk', label: 'Refocus After Keyboard', description: 'Focus the terminal again when the virtual keyboard closes' },

    { group: 'extra_keys', kind: 'toggle', key: 'handheld_mode', label: 'Handheld Mode', description: 'Enabling this will pre-allocate the area used by virtual keyboard' },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys', label: 'Enable Extra keys', description: 'Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys' },
    { group: 'extra_keys', kind: 'select', key: 'extra_keys_position', label: 'Extra Keys Position', description: 'Change where the extra keys are shown', options: [
        { label: 'Bottom', data: 'bottom' },
        { label: 'Left', data: 'left' },
        { label: 'Right', data: 'right' },
    ] },
    { group: 'extra_keys', kind: 'select', key: 'extra_keys_layout', label: 'Extra Keys Layout', description: 'Change how the extra keys are arranged', options: [
        { label: 'Single row', data: 'row' },
        { label: 'Grid', data: 'grid' },
    ] },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys_tab', label: 'Tab Keys', description: 'Show Tab and Shift+Tab in the extra keys' },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys_nano', label: 'Nano Keys', description: 'Show ^O and ^X in the extra keys' },

    { group: 'behavior', kind: 'toggle', key: 'open_terminal_on_create', label: 'Open New Terminals', description: 'Open a terminal right after adding it' },
    { group: 'behavior', kind: 'toggle', key: 'bell_notifications', label: 'Bell Notifications', description: 'Show a notification when a terminal in the background rings the bell' },

    { group: 'advanced', kind: 'select', key: 'io_transport', label: 'Terminal I/O', description: 'Change how terminal input and output are sent', options: [
        { label: 'Direct', data: 'websocket' },
        { label: 'Decky events', data: 'decky' },
    ] },

    { group: 'experimental', kind: 'toggle', key: 'use_display', label: 'Use Display', description: 'Set Display environment variable to allow GUI Applications to run' },
    { group: 'experimental', kind: 'toggle', key: 'capture_input', label: 'Capture Terminal Input', description: 'Keep arrows, Tab, Esc and Enter in the terminal instead of moving Steam focus' },
    { group: 'experimental', kind: 'toggle', key: 'gamepad_ab_keys', label: 'A/B Send Enter/Esc', description: 'Send Enter with A and Esc with B while input is captured' },
    { group: 'experimental', kind: 'toggle', key: 'persistent_sessions', label: 'Persistent Sessions', description: 'Keep terminals running after the page or plugin closes' },
    { group: 'experimental', kind: 'toggle', key: 'external_api', label: 'Terminal API', description: 'Let other plugins and scripts show their own terminals here' },
];
