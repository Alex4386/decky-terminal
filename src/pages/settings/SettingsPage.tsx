import { call } from "@decky/api";
import {
    ConfirmModal, DialogBody, DialogButton, DialogControlsSection, DialogControlsSectionHeader,
    Dropdown, DropdownItem, Field, Focusable, SteamSpinner, TextField, ToggleField, showModal,
  } from "@decky/ui";
import { FC, useEffect, useRef, useState } from "react";
import { FaMinus, FaPlus } from "react-icons/fa";
import { Config, parsePositiveInt, withDefaults } from "../../common/config";
import { ROWS, Row, SETTINGS_GROUPS } from "../../common/settings_rows";

// xterm's own default size, shown until the user picks one
const DEFAULT_FONT_SIZE = 15;
const MIN_FONT_SIZE = 6;
const MAX_FONT_SIZE = 48;
const stepper = { minWidth: 0, width: '40px', height: '40px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' };

const SettingsPage: FC = () => {
    const [config, setConfig] = useState<Config | null>(null);
    const [shells, setShells] = useState<string[]>([]);
    const [fonts, setFonts] = useState<string[]>([]);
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

        call<[], string[]>("get_fonts").then(setFonts).catch(() => setFonts([]));

        return flush;
    }, []);

    const resetToDefaults = () => {
        showModal(
            <ConfirmModal
                strTitle="Reset to defaults"
                strDescription="This resets every Decky Terminal setting, including extra keys profiles."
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

    const renderRow = (row: Row, config: Config) => {
        switch (row.kind) {
            case 'toggle':
                return <ToggleField
                    key={row.key}
                    label={row.label}
                    description={row.description}
                    checked={config[row.key]}
                    onChange={(value) => update({ [row.key]: value })} />;
            case 'shell':
                return <DropdownItem
                    key={row.key}
                    label={row.label}
                    description={row.description}
                    selectedOption={config.default_shell}
                    onChange={(e) => update({ default_shell: e.data })}
                    rgOptions={[
                        { label: 'Login shell', data: '' },
                        ...shells.map((n) => ({ label: n, data: n })),
                    ]} />;
            case 'font': {
                const size = config.font_size ?? DEFAULT_FONT_SIZE;
                const step = (delta: number) =>
                    update({ font_size: Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size + delta)) });
                return <Field key={row.key} label={row.label} description={row.description} childrenContainerWidth="max">
                    <Focusable flow-children="horizontal" style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                        <div style={{ flexGrow: 1, minWidth: 0 }}>
                            <Dropdown
                                selectedOption={config.font_family}
                                onChange={(e) => update({ font_family: e.data })}
                                rgOptions={[
                                    { label: 'Default', data: '' },
                                    // a font typed into config.json before the list existed stays selectable
                                    ...(config.font_family && !fonts.includes(config.font_family) ? [config.font_family] : []),
                                    ...fonts,
                                ].map((f) => typeof f === 'string' ? { label: f, data: f } : f)} />
                        </div>
                        <DialogButton data-testid="font-size-down" style={stepper} disabled={size <= MIN_FONT_SIZE} onClick={() => step(-1)}><FaMinus /></DialogButton>
                        <div data-testid="font-size" style={{ minWidth: '2.5rem', textAlign: 'center' }}>{size}</div>
                        <DialogButton data-testid="font-size-up" style={stepper} disabled={size >= MAX_FONT_SIZE} onClick={() => step(1)}><FaPlus /></DialogButton>
                    </Focusable>
                </Field>;
            }
            case 'number':
                return <Field key={row.key} label={row.label} description={row.description}>
                    <div style={{ width: '160px' }}>
                        <TextField
                            mustBeNumeric={true}
                            value={config[row.key]?.toString() ?? ""}
                            onChange={(e) => update({ [row.key]: parsePositiveInt(e.target.value) } as Partial<Config>, true)} />
                    </div>
                </Field>;
        }
    };

    if (!config) return <SteamSpinner />;
    return (
        <DialogBody>
            {SETTINGS_GROUPS.map((group) =>
                <DialogControlsSection key={group.id}>
                    <DialogControlsSectionHeader>{group.title}</DialogControlsSectionHeader>
                    {ROWS.filter((row) => row.group === group.id).map((row) => renderRow(row, config))}
                </DialogControlsSection>
            )}
            <DialogControlsSection>
                <Field label="Reset to Defaults">
                    <DialogButton style={{ width: '160px', minWidth: '160px' }} onClick={resetToDefaults}>Reset</DialogButton>
                </Field>
            </DialogControlsSection>
        </DialogBody>
    );
  };

  export default SettingsPage;
