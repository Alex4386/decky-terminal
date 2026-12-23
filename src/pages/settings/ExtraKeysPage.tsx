import { call } from "@decky/api";
import {
  ConfirmModal, DialogBody, DialogControlsSection, DialogControlsSectionHeader, Dropdown, Field,
  Focusable, Menu, MenuItem, SteamSpinner, TextField, ToggleField, showContextMenu, showModal,
} from "@decky/ui";
import { FC, useEffect, useState } from "react";
import { FaEllipsisH, FaPlus } from "react-icons/fa";
import { IconDialogButton } from "../../common/components";
import { Config, withDefaults } from "../../common/config";
import { KeyCap, keyCapStyle } from "../../common/extra_keys";
import { addKey, editKey } from "../../common/key_picker";
import { KeyProfile, ProfileKey, keyLabel, moveKey, nextProfileName, readProfiles } from "../../common/keys";

const saveConfig = (config: Partial<Config>) => call<[config: Partial<Config>], boolean>("append_config", config);

const ProfileNameModal: FC<{ title: string; ok: string; initial: string; onSave: (name: string) => void; closeModal?: () => void }> =
  ({ title, ok, initial, onSave, closeModal }) => {
    const [name, setName] = useState(initial);
    return <ConfirmModal
      strTitle={title}
      strOKButtonText={ok}
      bOKDisabled={!name.trim()}
      closeModal={closeModal}
      onOK={() => {
        if (!name.trim()) return;
        onSave(name.trim());
      }}>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
    </ConfirmModal>;
  };

const ExtraKeysPage: FC = () => {
  const [enabled, setEnabled] = useState(false);
  const [profiles, setProfiles] = useState<KeyProfile[] | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    (async () => {
      const config = withDefaults(await call<[], Record<string, unknown>>("get_config"));
      const list = readProfiles(config as unknown as Record<string, unknown>);
      setEnabled(config.extra_keys);
      setActive(Math.min(config.extra_keys_profile, list.length - 1));
      setProfiles(list);
    })();
  }, []);

  const save = (next: KeyProfile[], nextActive = active) => {
    setProfiles(next);
    setActive(nextActive);
    saveConfig({ extra_keys_profiles: next, extra_keys_profile: nextActive });
  };

  if (!profiles) return <SteamSpinner />;
  const profile = profiles[active];
  const profileName = (p: KeyProfile, i: number) => p.name.trim() || `Profile ${i + 1}`;
  const updateProfile = (patch: Partial<KeyProfile>) => save(profiles.map((p, i) => i === active ? { ...p, ...patch } : p));
  const setKeys = (keys: ProfileKey[]) => updateProfile({ keys });

  const keyMenu = (index: number, target?: EventTarget) => showContextMenu(
    <Menu label={keyLabel(profile.keys[index])}>
      <MenuItem onClick={() => editKey(profile.keys[index], (key) => setKeys(profile.keys.map((k, i) => i === index ? key : k)))}>Edit</MenuItem>
      <MenuItem disabled={index === 0} onClick={() => setKeys(moveKey(profile.keys, index, index - 1))}>Move Left</MenuItem>
      <MenuItem disabled={index === profile.keys.length - 1} onClick={() => setKeys(moveKey(profile.keys, index, index + 1))}>Move Right</MenuItem>
      <MenuItem tone="destructive" onClick={() => setKeys(profile.keys.filter((_, i) => i !== index))}>Remove</MenuItem>
    </Menu>,
    target,
  );

  const newProfile = () => showModal(
    <ProfileNameModal title="New Profile" ok="Create" initial={nextProfileName(profiles)}
      onSave={(name) => save([...profiles, { name, keys: [] }], profiles.length)} />
  );

  const profileMenu = (target?: EventTarget) => showContextMenu(
    <Menu label={profileName(profile, active)}>
      <MenuItem onClick={() => showModal(
        <ProfileNameModal title="Rename Profile" ok="Save" initial={profileName(profile, active)} onSave={(name) => updateProfile({ name })} />
      )}>Rename</MenuItem>
      <MenuItem onClick={() => save([...profiles, { name: nextProfileName(profiles), keys: [...profile.keys] }], profiles.length)}>Duplicate</MenuItem>
      <MenuItem tone="destructive" disabled={profiles.length === 1} onClick={() => showModal(
        <ConfirmModal
          strTitle="Delete Profile"
          strDescription={`Delete "${profileName(profile, active)}"?`}
          strOKButtonText="Delete"
          bDestructiveWarning={true}
          onOK={() => save(profiles.filter((_, i) => i !== active), Math.max(0, active - 1))} />
      )}>Delete</MenuItem>
    </Menu>,
    target,
  );

  return (
    <DialogBody>
      <DialogControlsSection>
        <ToggleField
          label="Extra Keys"
          description="Show a row of keys under the terminal"
          checked={enabled}
          onChange={(value) => {
            setEnabled(value);
            saveConfig({ extra_keys: value });
          }} />
        <Field label="Profile" childrenContainerWidth="max">
          <Focusable flow-children="horizontal" style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
            <div style={{ flexGrow: 1, minWidth: 0 }}>
              <Dropdown
                selectedOption={active}
                rgOptions={profiles.map((p, i) => ({ label: profileName(p, i), data: i }))}
                onChange={(option) => save(profiles, option.data)} />
            </div>
            <IconDialogButton aria-label="New Profile" onClick={newProfile}><FaPlus /></IconDialogButton>
            <IconDialogButton aria-label="Profile Options" onClick={(e) => profileMenu(e.currentTarget ?? undefined)}><FaEllipsisH /></IconDialogButton>
          </Focusable>
        </Field>
      </DialogControlsSection>

      <DialogControlsSection>
        <DialogControlsSectionHeader>Keys</DialogControlsSectionHeader>
        <Focusable data-testid="profile-keys" style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', padding: '.5rem 0' }}>
          {profile.keys.map((key, index) =>
            <IconDialogButton key={index} style={keyCapStyle} onClick={(e) => keyMenu(index, e.currentTarget ?? undefined)}>
              <KeyCap keyId={key} />
            </IconDialogButton>
          )}
          <IconDialogButton
            data-testid="add-key"
            aria-label="Add Key"
            onClick={() => addKey((key) => setKeys([...profile.keys, key]))}
          ><FaPlus /></IconDialogButton>
        </Focusable>
      </DialogControlsSection>
    </DialogBody>
  );
};

export default ExtraKeysPage;
