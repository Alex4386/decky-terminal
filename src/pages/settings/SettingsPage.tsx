import { call } from "@decky/api";
import {
    ConfirmModal, DialogButton, Dropdown,
    Focusable, SteamSpinner, TextField, ToggleField, showModal, staticClasses,
  } from "@decky/ui";
import { VFC, useEffect, useRef, useState } from "react";
import { Config, EXPERIMENTAL_KEYS, parsePositiveInt, withDefaults } from "../../common/config";

type BoolKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config];

type Row = { label: string; description: string } & (
    | { kind: 'toggle'; key: BoolKey }
    | { kind: 'shell'; key: 'default_shell' }
    | { kind: 'text'; key: 'font_family' }
    | { kind: 'number'; key: 'font_size' | 'scrollback' }
    | { kind: 'select'; key: 'io_transport' | 'extra_keys_position' | 'extra_keys_layout'; options: { label: string; data: string }[] }
);

const ROWS: Row[] = [
    { kind: 'shell', key: 'default_shell', label: 'Default Shell', description: 'Change the default shell of the terminal' },
    { kind: 'toggle', key: 'login_shell', label: 'Login Shell', description: 'Start the shell as a login shell (-l) so profile files are loaded' },
    { kind: 'text', key: 'font_family', label: 'Font Family', description: 'Change the font of the terminal' },
    { kind: 'number', key: 'font_size', label: 'Font Size', description: 'Change the font size of the terminal' },
    { kind: 'number', key: 'scrollback', label: 'Scrollback', description: 'Number of lines kept above the screen (default 5000)' },
    { kind: 'toggle', key: 'unicode11_widths', label: 'Unicode 11 Widths', description: 'Measure emoji and wide symbols like the shell does, so prompts and TUIs stay aligned' },
    { kind: 'toggle', key: 'use_dpad', label: 'DPad Arrowkeys', description: 'Use DPads as arrow key in terminal' },
    { kind: 'toggle', key: 'disable_virtual_keyboard', label: 'Disable Virtual Keyboard', description: "Use if you don't want virtual keyboard to popup when terminal is clicked or keyboard button is pressed" },
    { kind: 'toggle', key: 'handheld_mode', label: 'Handheld Mode', description: 'Enabling this will pre-allocate the area used by virtual keyboard' },
    { kind: 'toggle', key: 'extra_keys', label: 'Enable Extra keys', description: 'Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys' },
    { kind: 'select', key: 'extra_keys_position', label: 'Extra Keys Position', description: 'Needs Extra keys. Below the terminal, or a scrollable column beside it that keeps the terminal height', options: [
        { label: 'Bottom (default)', data: 'bottom' },
        { label: 'Left', data: 'left' },
        { label: 'Right', data: 'right' },
    ] },
    { kind: 'select', key: 'extra_keys_layout', label: 'Extra Keys Layout', description: 'Needs Extra keys. Grid wraps the keys into rows with Up above Left/Down/Right, or a 2-wide column beside the terminal', options: [
        { label: 'Single row (default)', data: 'row' },
        { label: 'Grid', data: 'grid' },
    ] },
    { kind: 'toggle', key: 'capture_physical_keys', label: 'Capture Physical Keys', description: 'Send arrows, Esc and F-keys of a physical keyboard to the terminal instead of Steam (hold Ctrl for Steam shortcuts)' },
    { kind: 'toggle', key: 'shift_enter_sends_meta_enter', label: 'Shift+Enter Sends Meta+Enter', description: 'Send ESC CR on Shift+Enter, a new line in tools like Claude Code (in bash it switches to vi mode)' },
    { kind: 'toggle', key: 'disable_ctrl_v_paste', label: 'Send Ctrl+V to Terminal', description: 'Send ^V to the terminal instead of pasting (disables Paste button on virtual keyboard)' },
    { kind: 'toggle', key: 'open_terminal_on_create', label: 'Open New Terminals', description: 'Open a terminal right after adding it from the side panel' },
    { kind: 'toggle', key: 'custom_wheel_handling', label: 'Mouse Wheel Handling', description: 'Handle the wheel in the plugin: mouse reports for apps with mouse support, arrow keys in full-screen apps, scrollback otherwise' },
    { kind: 'toggle', key: 'bell_notifications', label: 'Bell Notifications', description: 'Show a notification when a terminal you are not looking at rings the bell' },
    { kind: 'select', key: 'io_transport', label: 'Terminal I/O', description: 'Private channel keeps keystrokes and output out of Steam logs; Decky events are the old path, for troubleshooting', options: [
        { label: 'Private (default)', data: 'websocket' },
        { label: 'Decky events', data: 'decky' },
    ] },
    { kind: 'toggle', key: 'use_display', label: 'Use Display', description: 'Set Display environment variable to allow GUI Applications to run' },
    { kind: 'toggle', key: 'capture_input', label: 'Capture Terminal Input', description: 'Keep arrows, Tab, Esc and Enter in the terminal instead of moving Steam focus. Ctrl+Shift+F10 or the status button releases' },
    { kind: 'toggle', key: 'gamepad_ab_keys', label: 'A/B Send Enter/Esc', description: 'Needs Capture Terminal Input. While captured A sends Enter and B sends Esc; hold B to release and use Back' },
    { kind: 'toggle', key: 'persistent_sessions', label: 'Persistent Sessions', description: 'Requires tmux. New terminals run in tmux and survive closing the page and plugin restarts; scrollback lives in tmux (wheel scrolls it). Removing a terminal ends its session' },
    { kind: 'toggle', key: 'external_api', label: 'Terminal API', description: 'Let other plugins and scripts (same user or root) show their own pty here through a local socket. They cannot run commands. Applies immediately; see docs/API.md' },
];

const isExperimental = (row: Row) => EXPERIMENTAL_KEYS.includes(row.key);

const SettingsPage: VFC = () => {
    const [config, setConfig] = useState<Config | null>(null);
    const [shells, setShells] = useState<string[]>([]);
    const pendingRef = useRef<Partial<Config>>({});
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const flush = () => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        const pending = pendingRef.current;
        pendingRef.current = {};
        if (Object.keys(pending).length > 0) {
            call<[config: Partial<Config>], boolean>("append_config", pending);
        }
    };

    // Optimistic: the UI updates immediately, text fields are written debounced
    const update = (patch: Partial<Config>, debounce = false) => {
        setConfig((prev) => prev && { ...prev, ...patch });
        pendingRef.current = { ...pendingRef.current, ...patch };
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        if (debounce) saveTimerRef.current = setTimeout(flush, 500);
        else flush();
    };

    useEffect(() => {
        (async () => {
            setConfig(withDefaults(await call<[], Record<string, unknown>>("get_config")));
        })();
        (async () => {
            try {
                setShells(await call<[], string[]>("get_shells"));
            } catch (e) {
                setShells(["/bin/bash"]);
            }
        })();

        return flush;
    }, []);

    const resetToDefaults = () => {
        showModal(
            <ConfirmModal
                strTitle="Reset to defaults"
                strDescription="This resets every Decky Terminal setting, including custom keys."
                strOKButtonText="Reset"
                bDestructiveWarning={true}
                onOK={async () => {
                    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
                    pendingRef.current = {};
                    await call<[], boolean>("reset_config");
                    setConfig(withDefaults(await call<[], Record<string, unknown>>("get_config")));
                }} />
        );
    };

    const renderControl = (row: Row, config: Config) => {
        switch (row.kind) {
            case 'toggle':
                return <ToggleField
                    checked={config[row.key]}
                    onChange={(value) => update({ [row.key]: value })}
                    bottomSeparator={"none"} />;
            case 'shell':
                return <Dropdown
                    selectedOption={config.default_shell}
                    onChange={(e) => update({ default_shell: e.data })}
                    rgOptions={[
                        { label: 'Login shell (default)', data: '' },
                        ...shells.map((n) => ({ label: n, data: n })),
                    ]} />;
            case 'select':
                return <Dropdown
                    selectedOption={config[row.key]}
                    onChange={(e) => update({ [row.key]: e.data })}
                    rgOptions={row.options} />;
            case 'text':
                return <TextField
                    value={config[row.key]}
                    onChange={(e) => update({ [row.key]: e.target.value }, true)} />;
            case 'number':
                return <TextField
                    mustBeNumeric={true}
                    value={config[row.key]?.toString() ?? ""}
                    onChange={(e) => update({ [row.key]: parsePositiveInt(e.target.value) }, true)} />;
        }
    };

    const renderRow = (row: Row, config: Config) => (
        <Focusable
            key={row.key}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
                <div className={staticClasses.Text}>{row.label}{isExperimental(row) ? " (Experimental)" : ""}</div>
                <div className={staticClasses.Label}>{row.description}</div>
            </div>
            <div style={{ minWidth: row.kind === 'shell' || row.kind === 'select' ? '150px' : '200px' }}>
                {renderControl(row, config)}
            </div>
        </Focusable>
    );

    if (!config) return <SteamSpinner />;
    return (
        <Focusable style={{ display: 'flex', gap: '1rem', marginTop: '1rem', flexDirection: 'column'}}>
            {ROWS.filter((row) => !isExperimental(row)).map((row) => renderRow(row, config))}
            <div className={staticClasses.PanelSectionTitle}>Experimental</div>
            {ROWS.filter(isExperimental).map((row) => renderRow(row, config))}
            <DialogButton onClick={resetToDefaults}>Reset to defaults</DialogButton>
        </Focusable>
    );
  };

  export default SettingsPage;
