import { call } from "@decky/api";
import {
    ButtonItem, DialogBody, DialogBodyText, DialogControlsSection, DialogControlsSectionHeader,
    Focusable, SteamSpinner, TextField,
  } from "@decky/ui";
import { FC, useEffect, useRef, useState } from "react";
import { FaPlus, FaTrash } from "react-icons/fa";
import { IconDialogButton } from "../../common/components";
import { CustomKey, decodeKeySequence, parseCustomKeys } from "../../common/keys";

const describeSequence = (send: string): string => {
    const decoded = decodeKeySequence(send);
    if (decoded.length === 0) return "(empty)";

    return Array.from(decoded)
        .map((char) => {
            const code = char.charCodeAt(0);
            if (code === 0x1b) return "ESC";
            if (code < 0x20 || code === 0x7f) return "0x" + code.toString(16).padStart(2, "0");
            return char;
        })
        .join(" ");
};

const ExtraKeysPage: FC = () => {
    const [customKeys, setCustomKeys] = useState<CustomKey[] | null>(null);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingKeysRef = useRef<CustomKey[] | null>(null);

    const flush = () => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (pendingKeysRef.current) {
            call<[config: Record<string, unknown>], boolean>("append_config", { custom_keys: pendingKeysRef.current });
            pendingKeysRef.current = null;
        }
    };

    useEffect(() => {
        (async () => {
            const config = await call<[], Record<string, unknown>>("get_config");
            setCustomKeys(parseCustomKeys(config?.custom_keys));
        })();

        // save edits made just before leaving the page instead of dropping them
        return flush;
    }, []);

    // Debounced so typing in a field doesn't write the config on every keystroke
    const updateKeys = (keys: CustomKey[]) => {
        setCustomKeys(keys);
        pendingKeysRef.current = keys;

        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(flush, 500);
    };

    const updateKey = (index: number, key: Partial<CustomKey>) => {
        if (!customKeys) return;
        updateKeys(customKeys.map((k, i) => i === index ? { ...k, ...key } : k));
    };

    const addKey = () => {
        updateKeys([...(customKeys ?? []), { label: "", send: "" }]);
    };

    const removeKey = (index: number) => {
        if (!customKeys) return;
        updateKeys(customKeys.filter((_, i) => i !== index));
    };

    if (!customKeys) return <SteamSpinner />;
    return (
        <DialogBody>
            <DialogControlsSection>
                <DialogControlsSectionHeader>Custom Keys</DialogControlsSectionHeader>
                <DialogBodyText>
                    Shown in the extra keys row when Extra keys is enabled.
                    Use <code>^X</code> for control keys, <code>\e</code> for escape, <code>\xHH</code> for hex and <code>\r</code> for enter.
                </DialogBodyText>

                {
                    // custom row: a key's label, sequence and delete button side by side
                    customKeys.map((key, index) =>
                        <Focusable
                            key={index}
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                            <div style={{ width: '120px' }}>
                                <TextField
                                    label="Label"
                                    value={key.label}
                                    onChange={(e) => updateKey(index, { label: e.target.value })} />
                            </div>
                            <div style={{ flexGrow: 1 }}>
                                <TextField
                                    label="Sends"
                                    description={describeSequence(key.send)}
                                    value={key.send}
                                    onChange={(e) => updateKey(index, { send: e.target.value })} />
                            </div>
                            <IconDialogButton style={{ alignSelf: 'center' }} onClick={() => removeKey(index)}>
                                <FaTrash />
                            </IconDialogButton>
                        </Focusable>
                    )
                }

                <ButtonItem layout="below" onClick={addKey}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.5rem'}}>
                        <FaPlus />
                        <span>Add Key</span>
                    </div>
                </ButtonItem>
            </DialogControlsSection>
        </DialogBody>
    );
  };

  export default ExtraKeysPage;
