import { call } from "@decky/api";
import {
    ConfirmModal, DialogButton, Dropdown,
    Focusable, SteamSpinner, TextField, ToggleField, showModal, quickAccessControlsClasses,
  } from "@decky/ui";
import { FC, useEffect, useRef, useState } from "react";
import { Config, parsePositiveInt, withDefaults } from "../../common/config";
import { ROWS, Row, SETTINGS_GROUPS } from "../../common/settings_rows";

const SettingsPage: FC = () => {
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
                <div className={quickAccessControlsClasses.Text}>{row.label}</div>
                <div className={quickAccessControlsClasses.Label}>{row.description}</div>
                {row.source && <div className={quickAccessControlsClasses.Label} style={{ fontSize: '0.8em', opacity: 0.7 }}>From {row.source}'s fork</div>}
            </div>
            <div style={{ minWidth: row.kind === 'shell' || row.kind === 'select' ? '150px' : '200px' }}>
                {renderControl(row, config)}
            </div>
        </Focusable>
    );

    if (!config) return <SteamSpinner />;
    return (
        <Focusable style={{ display: 'flex', gap: '1rem', marginTop: '1rem', flexDirection: 'column'}}>
            {SETTINGS_GROUPS.map((group) => [
                <div key={`group:${group.id}`}>
                    <div className={quickAccessControlsClasses.PanelSectionTitle}>{group.title}</div>
                    <div className={quickAccessControlsClasses.Label}>{group.subtitle}</div>
                </div>,
                ...ROWS.filter((row) => row.group === group.id).map((row) => renderRow(row, config)),
            ])}
            <DialogButton onClick={resetToDefaults}>Reset to defaults</DialogButton>
        </Focusable>
    );
  };

  export default SettingsPage;
