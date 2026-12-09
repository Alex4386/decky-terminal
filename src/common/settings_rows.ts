// Pure data (type-only imports), so node --test can check it without React or @decky.
import type { Config } from './config';

type BoolKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config];

export const SETTINGS_GROUPS = [
    { id: 'shell', title: 'Shell', subtitle: 'How new terminals start' },
    { id: 'appearance', title: 'Appearance', subtitle: 'Font and screen' },
    { id: 'input', title: 'Input', subtitle: 'Keyboard, controller and mouse' },
    { id: 'extra_keys', title: 'Extra Keys', subtitle: 'On-screen soft keys' },
    { id: 'behavior', title: 'Behavior', subtitle: 'Panel and notifications' },
    { id: 'privacy', title: 'Privacy', subtitle: 'Where terminal data goes' },
    { id: 'experimental', title: 'Experimental', subtitle: 'Off by default; may change or break on Steam updates' },
] as const;
export type SettingsGroup = typeof SETTINGS_GROUPS[number]['id'];

// source: the community fork the option came from, shown as "From <source>'s fork"
export type Row = { label: string; description: string; group: SettingsGroup; source?: string } & (
    | { kind: 'toggle'; key: BoolKey }
    | { kind: 'shell'; key: 'default_shell' }
    | { kind: 'text'; key: 'font_family' }
    | { kind: 'number'; key: 'font_size' | 'scrollback' }
    | { kind: 'select'; key: 'io_transport' | 'extra_keys_position' | 'extra_keys_layout'; options: { label: string; data: string }[] }
);

export const ROWS: Row[] = [
    { group: 'shell', kind: 'shell', key: 'default_shell', label: 'Default Shell', description: 'Change the default shell of the terminal' },
    { group: 'shell', kind: 'toggle', key: 'login_shell', label: 'Login Shell', description: 'Start the shell as a login shell (-l) so profile files are loaded', source: 'mweitl' },
    { group: 'shell', kind: 'toggle', key: 'clean_environment', label: 'Clean Environment', description: "Build the shell environment from your user account (locale, ~/.local/bin). Off inherits Decky's service environment like 0.5.x", source: 'mweitl' },

    { group: 'appearance', kind: 'text', key: 'font_family', label: 'Font Family', description: 'Change the font of the terminal' },
    { group: 'appearance', kind: 'number', key: 'font_size', label: 'Font Size', description: 'Change the font size of the terminal' },
    { group: 'appearance', kind: 'number', key: 'scrollback', label: 'Scrollback', description: 'Number of lines kept above the screen (default 5000)', source: 'mweitl' },
    { group: 'appearance', kind: 'toggle', key: 'unicode11_widths', label: 'Unicode 11 Widths', description: 'Measure emoji and wide symbols like the shell does, so prompts and TUIs stay aligned', source: 'mweitl' },

    { group: 'input', kind: 'toggle', key: 'use_dpad', label: 'DPad Arrowkeys', description: 'Use DPads as arrow key in terminal' },
    { group: 'input', kind: 'toggle', key: 'disable_virtual_keyboard', label: 'Disable Virtual Keyboard', description: "Use if you don't want virtual keyboard to popup when terminal is clicked or keyboard button is pressed" },
    { group: 'input', kind: 'toggle', key: 'capture_physical_keys', label: 'Capture Physical Keys', description: 'Send arrows, Esc and F-keys of a physical keyboard to the terminal instead of Steam (hold Ctrl for Steam shortcuts)', source: 'mweitl' },
    { group: 'input', kind: 'toggle', key: 'shift_enter_sends_meta_enter', label: 'Shift+Enter Sends Meta+Enter', description: 'Send ESC CR on Shift+Enter, a new line in tools like Claude Code (in bash it switches to vi mode)', source: 'mweitl' },
    { group: 'input', kind: 'toggle', key: 'disable_ctrl_v_paste', label: 'Send Ctrl+V to Terminal', description: 'Send ^V to the terminal instead of pasting (disables Paste button on virtual keyboard)' },
    { group: 'input', kind: 'toggle', key: 'custom_wheel_handling', label: 'Mouse Wheel Handling', description: 'Handle the wheel in the plugin: mouse reports for apps with mouse support, arrow keys in full-screen apps, scrollback otherwise', source: 'mweitl' },
    { group: 'input', kind: 'toggle', key: 'refocus_after_osk', label: 'Refocus After Keyboard', description: 'Give captured input back to the terminal when the on-screen keyboard closes', source: 'vrgimael' },

    { group: 'extra_keys', kind: 'toggle', key: 'handheld_mode', label: 'Handheld Mode', description: 'Enabling this will pre-allocate the area used by virtual keyboard' },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys', label: 'Enable Extra keys', description: 'Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys (edit custom keys on the Extra Keys page)' },
    { group: 'extra_keys', kind: 'select', key: 'extra_keys_position', label: 'Extra Keys Position', description: 'Needs Extra keys. Below the terminal, or a scrollable column beside it that keeps the terminal height', options: [
        { label: 'Bottom (default)', data: 'bottom' },
        { label: 'Left', data: 'left' },
        { label: 'Right', data: 'right' },
    ] },
    { group: 'extra_keys', kind: 'select', key: 'extra_keys_layout', label: 'Extra Keys Layout', description: 'Needs Extra keys. Grid wraps the keys into rows with Up above Left/Down/Right, or a 2-wide column beside the terminal', options: [
        { label: 'Single row (default)', data: 'row' },
        { label: 'Grid', data: 'grid' },
    ] },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys_tab', label: 'Tab Keys', description: 'Needs Extra keys. Show Tab and Shift+Tab', source: 'mweitl' },
    { group: 'extra_keys', kind: 'toggle', key: 'extra_keys_nano', label: 'Nano Keys', description: 'Needs Extra keys. Show ^O and ^X (save and exit in nano)', source: 'Efreak' },

    { group: 'behavior', kind: 'toggle', key: 'open_terminal_on_create', label: 'Open New Terminals', description: 'Open a terminal right after adding it from the side panel', source: 'mweitl' },
    { group: 'behavior', kind: 'toggle', key: 'bell_notifications', label: 'Bell Notifications', description: 'Show a notification when a terminal you are not looking at rings the bell', source: 'mweitl' },

    { group: 'privacy', kind: 'select', key: 'io_transport', label: 'Terminal I/O', description: 'Private channel keeps keystrokes and output out of Steam logs; Decky events are the old path, for troubleshooting', source: 'mweitl', options: [
        { label: 'Private (default)', data: 'websocket' },
        { label: 'Decky events', data: 'decky' },
    ] },

    { group: 'experimental', kind: 'toggle', key: 'use_display', label: 'Use Display', description: 'Set Display environment variable to allow GUI Applications to run' },
    { group: 'experimental', kind: 'toggle', key: 'capture_input', label: 'Capture Terminal Input', description: 'Keep arrows, Tab, Esc and Enter in the terminal instead of moving Steam focus. Ctrl+Shift+F10 or the status button releases', source: 'vrgimael' },
    { group: 'experimental', kind: 'toggle', key: 'gamepad_ab_keys', label: 'A/B Send Enter/Esc', description: 'Needs Capture Terminal Input. While captured A sends Enter and B sends Esc; hold B to release and use Back', source: 'vrgimael' },
    { group: 'experimental', kind: 'toggle', key: 'persistent_sessions', label: 'Persistent Sessions', description: 'Requires tmux. New terminals run in tmux and survive closing the page and plugin restarts; scrollback lives in tmux (wheel scrolls it). Removing a terminal ends its session', source: 'mweitl' },
    { group: 'experimental', kind: 'toggle', key: 'external_api', label: 'Terminal API', description: 'Let other plugins and scripts (same user or root) show their own pty here through a local socket. They cannot run commands. Applies immediately; see docs/API.md' },
];
