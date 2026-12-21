import { call } from "@decky/api";
import {
    ConfirmModal, DialogBody, DialogBodyText, DialogButton, DialogControlsSection, DialogControlsSectionHeader,
    DropdownItem, SteamSpinner, TextField, ToggleField, showModal,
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

    const description = (row: Row) => <>
        {row.description}
        {row.source && <div style={{ fontSize: '0.8em', opacity: 0.7 }}>From {row.source}'s fork</div>}
    </>;

    const renderRow = (row: Row, config: Config) => {
        switch (row.kind) {
            case 'toggle':
                return <ToggleField
                    key={row.key}
                    label={row.label}
                    description={description(row)}
                    checked={config[row.key]}
                    onChange={(value) => update({ [row.key]: value })} />;
            case 'shell':
                return <DropdownItem
                    key={row.key}
                    label={row.label}
                    description={description(row)}
                    selectedOption={config.default_shell}
                    onChange={(e) => update({ default_shell: e.data })}
                    rgOptions={[
                        { label: 'Login shell (default)', data: '' },
                        ...shells.map((n) => ({ label: n, data: n })),
                    ]} />;
            case 'select':
                return <DropdownItem
                    key={row.key}
                    label={row.label}
                    description={description(row)}
                    selectedOption={config[row.key]}
                    onChange={(e) => update({ [row.key]: e.data })}
                    rgOptions={row.options} />;
            case 'text':
                return <TextField
                    key={row.key}
                    label={row.label}
                    description={description(row)}
                    value={config[row.key]}
                    onChange={(e) => update({ [row.key]: e.target.value }, true)} />;
            case 'number':
                return <TextField
                    key={row.key}
                    label={row.label}
                    description={description(row)}
                    mustBeNumeric={true}
                    value={config[row.key]?.toString() ?? ""}
                    onChange={(e) => update({ [row.key]: parsePositiveInt(e.target.value) }, true)} />;
        }
    };

    if (!config) return <SteamSpinner />;
    return (
        <DialogBody>
            {SETTINGS_GROUPS.map((group) =>
                <DialogControlsSection key={group.id}>
                    <DialogControlsSectionHeader>{group.title}</DialogControlsSectionHeader>
                    <DialogBodyText>{group.subtitle}</DialogBodyText>
                    {ROWS.filter((row) => row.group === group.id).map((row) => renderRow(row, config))}
                </DialogControlsSection>
            )}
            <DialogButton onClick={resetToDefaults}>Reset to defaults</DialogButton>
        </DialogBody>
    );
  };

  export default SettingsPage;
