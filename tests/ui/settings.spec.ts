import { Page } from '@playwright/test';
import { test, expect, harnessUrl, calls, savedConfig } from './fixtures';
import { ROWS, SETTINGS_GROUPS } from '../../src/common/settings_rows';

// the field (label, description, control) of one setting
const exactly = (text: string) => new RegExp('^' + text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + '$');
const settingRow = (page: Page, label: string) => page.locator('.dt-SidebarContent .gamepaddialog_Field')
  .filter({ has: page.locator('.gamepaddialog_FieldLabel', { hasText: exactly(label) }) });

// Steam's dropdown: open its menu, pick an option
const choose = async (page: Page, label: string, option: string) => {
  await settingRow(page, label).locator('.DialogDropDown').click();
  await page.getByRole('menu').getByRole('menuitemradio', { name: option, exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
};

const resetButton = (page: Page) => settingRow(page, 'Reset to Defaults').getByRole('button', { name: 'Reset', exact: true });

test('settings page: sections in order, every row', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await expect(resetButton(page)).toBeVisible();

  const sections = page.locator('.dt-SidebarContent .DialogControlsSection');
  await expect(sections.locator('.DialogControlsSectionHeader')).toHaveText(SETTINGS_GROUPS.map((g) => g.title));
  await expect(sections.locator('.DialogBodyText')).toHaveCount(0);
  for (const [i, group] of SETTINGS_GROUPS.entries()) {
    await expect(sections.nth(i).locator('.gamepaddialog_FieldLabel'))
      .toHaveText(ROWS.filter((r) => r.group === group.id).map((r) => r.label));
  }

  // rows appear in ROWS order, each a stock field with its description and a control; Reset last
  await expect(page.locator('.dt-SidebarContent .gamepaddialog_FieldLabel')).toHaveText([...ROWS.map((r) => r.label), 'Reset to Defaults']);
  for (const row of ROWS) {
    const item = settingRow(page, row.label);
    await expect(item.locator('.gamepaddialog_FieldDescription')).toHaveText(row.description);
    const control = { toggle: '[role=switch]', shell: '.DialogDropDown', font: '.DialogDropDown', number: 'input' }[row.kind];
    await expect(item.locator(control)).toHaveCount(1);
  }
  await expect(settingRow(page, 'Font').getByTestId('font-size')).toHaveText('15');

  // the fixed footer would land mid-page in a full-page capture
  await page.addStyleTag({ content: '#steam-footer { display: none }' });
  await expect(page).toHaveScreenshot('settings.png', { fullPage: true });
});

test('settings page: a toggle writes the config', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  const row = settingRow(page, 'Handheld Mode');
  await row.getByRole('switch').click();
  await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect(await calls(page)).toContainEqual(['append_config', { handheld_mode: true }]);
});

test('settings page: reset modal', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await resetButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Reset to defaults');
  await expect(dialog).toContainText('This resets every Decky Terminal setting, including extra keys profiles.');
  await expect(page).toHaveScreenshot('settings-reset-modal.png');

  await dialog.getByRole('button', { name: 'Reset' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await calls(page)).map(([r]) => r)).toContain('reset_config');
});

test('settings page: the shell dropdown writes the chosen option', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await choose(page, 'Default Shell', '/usr/bin/zsh');
  // dropdowns save at once
  expect(await savedConfig(page)).toEqual([{ default_shell: '/usr/bin/zsh' }]);
  await expect(settingRow(page, 'Default Shell').locator('.DialogDropDown')).toHaveText('/usr/bin/zsh');
});

test('settings page: the font dropdown lists the system fonts', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { font_family: '' } }));
  const dropdown = settingRow(page, 'Font').locator('.DialogDropDown');
  await expect(dropdown).toHaveText('Default');
  await dropdown.click();
  await expect(page.getByRole('menu').getByRole('menuitemradio')).toHaveText(['Default', 'DejaVu Sans Mono', 'Hack', 'Noto Sans Mono']);
  await page.getByRole('menu').getByRole('menuitemradio', { name: 'Hack', exact: true }).click();
  await expect(dropdown).toHaveText('Hack');
  expect(await savedConfig(page)).toEqual([{ font_family: 'Hack' }]);

  await choose(page, 'Font', 'Default');
  expect(await savedConfig(page)).toEqual([{ font_family: 'Hack' }, { font_family: '' }]);
});

test('settings page: a font not in the list stays selected', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { font_family: 'Fira Code' } }));
  const dropdown = settingRow(page, 'Font').locator('.DialogDropDown');
  await expect(dropdown).toHaveText('Fira Code');
  await dropdown.click();
  await expect(page.getByRole('menu').getByRole('menuitemradio')).toHaveText(['Default', 'Fira Code', 'DejaVu Sans Mono', 'Hack', 'Noto Sans Mono']);
});

test('settings page: the font size buttons step the size and save at once', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  const size = page.getByTestId('font-size');
  // unset shows the default size
  await expect(size).toHaveText('15');
  await page.getByTestId('font-size-up').click();
  await expect(size).toHaveText('16');
  expect(await savedConfig(page)).toEqual([{ font_size: 16 }]);
  await page.getByTestId('font-size-down').click();
  await page.getByTestId('font-size-down').click();
  await expect(size).toHaveText('14');
  expect(await savedConfig(page)).toEqual([{ font_size: 16 }, { font_size: 15 }, { font_size: 14 }]);
});

test('settings page: the font size stops at its bounds', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { font_size: 48 } }));
  await expect(page.getByTestId('font-size')).toHaveText('48');
  await expect(page.getByTestId('font-size-up')).toBeDisabled();
  await expect(page.getByTestId('font-size-down')).toBeEnabled();

  await page.goto(harnessUrl('settings', { config: { font_size: 6 } }));
  await expect(page.getByTestId('font-size')).toHaveText('6');
  await expect(page.getByTestId('font-size-down')).toBeDisabled();
  await expect(page.getByTestId('font-size-up')).toBeEnabled();
});

test('settings page: number fields drop invalid input and save debounced', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  // the field sits inline in its row, next to the label
  const scrollback = settingRow(page, 'Scrollback').locator('.gamepaddialog_FieldLabelRow input');
  await expect(scrollback).toHaveValue('5000');
  for (const bad of ['abc', '0', '-3']) {
    await scrollback.fill(bad);
    await expect(scrollback).toHaveValue('');
  }
  await scrollback.fill('2000');
  await expect(scrollback).toHaveValue('2000');
  // the edits above land as one write with the last value
  await expect.poll(() => savedConfig(page), { timeout: 3000 }).toEqual([{ scrollback: 2000 }]);

  await scrollback.fill('x');
  await expect(scrollback).toHaveValue('');
  await expect.poll(() => savedConfig(page), { timeout: 3000 }).toContainEqual({ scrollback: null });
});

test('settings page: a number field saves when leaving the page before the debounce', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await settingRow(page, 'Scrollback').locator('input').fill('1000');
  expect(await savedConfig(page)).toEqual([]);
  // switching pages unmounts the settings page, which flushes the pending edit
  await page.getByRole('button', { name: 'Extra Keys', exact: true }).click();
  expect(await savedConfig(page)).toEqual([{ scrollback: 1000 }]);
});

test('settings page: reset to defaults reloads the defaults', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { handheld_mode: true } }));
  const toggle = settingRow(page, 'Handheld Mode').getByRole('switch');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await resetButton(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset' }).click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  // the reset config gets the Default extra-keys profile when the page reloads it
  expect(await page.evaluate(() => (window as any).__harness.backend.config)).toEqual({
    extra_keys_profiles: [{ name: 'Default', keys: ['esc', 'tab', 'ctrl', 'alt', 'left', 'up', 'down', 'right'] }], extra_keys_profile: 0,
  });
});

test('settings page: cancelling reset keeps the config', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { handheld_mode: true } }));
  await resetButton(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(settingRow(page, 'Handheld Mode').getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect((await calls(page)).map(([r]) => r)).not.toContain('reset_config');
});

// EXTRA KEYS PAGE: the harness starts it with custom_keys q! and tmux from before profiles,
// so the backend adds Default and a Migrated profile (active) on the first load

const LEGACY_KEYS = ['esc', 'tab', 'shift+tab', 'fn', 'left', 'up', 'down', 'right', 'ctrl+c', 'ctrl+d', 'ctrl+r', 'ctrl+z', 'ctrl', 'alt',
  { label: 'q!', send: ':q!\\r' }, { label: 'tmux', send: '^B' }];
// Tab, Shift+Tab and the arrows are icons: their legend is the accessible name
const LEGACY_LABELS = ['Esc', '', '', 'Fn', '', '', '', '', '^C', '^D', '^R', '^Z', 'Ctrl', 'Alt', 'q!', 'tmux'];

const DEFAULT = { name: 'Default', keys: ['esc', 'tab', 'ctrl', 'alt', 'left', 'up', 'down', 'right'] };
const migrated = (keys: unknown[]) => ({ name: 'Migrated', keys });
const profileKeys = (page: Page) => page.getByTestId('profile-keys').locator('.DialogButton:not([data-testid="add-key"])');
const keyButton = (page: Page, label: string) => profileKeys(page).filter({ hasText: exactly(label) });
const lastSaved = async (page: Page) => (await savedConfig(page)).filter((c) => 'extra_keys_profiles' in c).pop();
const profileAction = async (page: Page, name: string) => {
  await settingRow(page, 'Profile').getByRole('button', { name: 'Profile Options' }).click();
  await menuItem(page, name).click();
};
const menuItem = (page: Page, name: string) => page.getByRole('menu').getByRole('menuitem', { name, exact: true });
const picker = (page: Page) => page.getByRole('dialog');
// the keyboard; Special Keys below has its own Ctrl and Alt
const pickerKey = (page: Page, label: string) => picker(page).getByTestId('keyboard').getByRole('button', { name: label, exact: true });

test('extra keys page: the keys from before profiles become the Migrated profile', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await expect(settingRow(page, 'Extra Keys').getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(settingRow(page, 'Profile').locator('.DialogDropDown')).toHaveText('Migrated');
  await expect(profileKeys(page)).toHaveText(LEGACY_LABELS);
  await expect(page.getByTestId('add-key')).toBeVisible();
  // the page writes nothing until something changes
  expect(await savedConfig(page)).toEqual([]);

  await choose(page, 'Profile', 'Default');
  await expect(profileKeys(page)).toHaveText(['Esc', '', 'Ctrl', 'Alt', '', '', '', '']);
  await choose(page, 'Profile', 'Migrated');
  await expect(page).toHaveScreenshot('settings-extra-keys.png');
});

test('extra keys page: the toggle writes the config', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await settingRow(page, 'Extra Keys').getByRole('switch').click();
  await expect(settingRow(page, 'Extra Keys').getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect(await savedConfig(page)).toEqual([{ extra_keys: true }]);
});

test('extra keys page: a key menu moves and removes the key', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await keyButton(page, 'Esc').click();
  await expect(page.getByRole('menu')).toHaveAttribute('aria-label', 'Esc');
  await expect(menuItem(page, 'Move Left')).toBeDisabled();
  await menuItem(page, 'Move Right').click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(profileKeys(page).nth(0)).toHaveAccessibleName('Tab');
  await expect(profileKeys(page).nth(1)).toHaveText('Esc');
  expect(await lastSaved(page)).toEqual({
    extra_keys_profiles: [DEFAULT, migrated(['tab', 'esc', ...LEGACY_KEYS.slice(2)])], extra_keys_profile: 1,
  });

  await keyButton(page, 'tmux').click();
  await expect(menuItem(page, 'Move Right')).toBeDisabled();
  await menuItem(page, 'Move Left').click();
  await expect(profileKeys(page).last()).toHaveText('q!');

  await keyButton(page, '^C').click();
  await menuItem(page, 'Remove').click();
  await expect(keyButton(page, '^C')).toHaveCount(0);
  await expect(profileKeys(page)).toHaveCount(LEGACY_KEYS.length - 1);
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated(
    ['tab', 'esc', ...LEGACY_KEYS.slice(2, 8), ...LEGACY_KEYS.slice(9, 14), LEGACY_KEYS[15], LEGACY_KEYS[14]],
  )]);
});

test('extra keys page: the picker adds a key, Ctrl turns c into ^C', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await page.getByTestId('add-key').click();
  await expect(picker(page)).toContainText('Add Key');
  await expect(pickerKey(page, 'c')).toBeVisible();
  // the pointer is still where + was, over a key it would highlight
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('settings-extra-keys-picker.png');

  await pickerKey(page, 'Ctrl').click();
  await expect(pickerKey(page, 'c')).toHaveCount(0);
  await pickerKey(page, '^C').click();
  await expect(picker(page)).toHaveCount(0);
  await expect(profileKeys(page).last()).toHaveText('^C');
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated([...LEGACY_KEYS, 'ctrl+c'])]);

  // Shift relabels the keys to their shifted characters
  await page.getByTestId('add-key').click();
  await pickerKey(page, 'Shift').click();
  await pickerKey(page, '|').click();
  await expect(profileKeys(page).last()).toHaveText('|');

  // a sticky modifier
  await page.getByTestId('add-key').click();
  const special = picker(page).locator('.DialogControlsSection', { hasText: 'Special Keys' });
  await special.getByRole('button', { name: 'Alt', exact: true }).click();
  await expect(profileKeys(page).last()).toHaveText('Alt');
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated([...LEGACY_KEYS, 'ctrl+c', '|', 'alt'])]);

  // the key that unfolds F1-F12
  await page.getByTestId('add-key').click();
  await special.getByRole('button', { name: 'Fn', exact: true }).click();
  await expect(profileKeys(page).last()).toHaveText('Fn');
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated([...LEGACY_KEYS, 'ctrl+c', '|', 'alt', 'fn'])]);
});

test('extra keys page: typing on a keyboard in the picker adds that key, Esc cancels', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await page.getByTestId('add-key').click();
  await page.keyboard.press('Alt+x');
  await expect(picker(page)).toHaveCount(0);
  await expect(profileKeys(page).last()).toHaveText('M-x');

  await page.getByTestId('add-key').click();
  await page.keyboard.press('Shift+Tab');
  await expect(profileKeys(page).last()).toHaveAccessibleName('⇧Tab');
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated([...LEGACY_KEYS, 'alt+x', 'shift+tab'])]);

  await page.getByTestId('add-key').click();
  await picker(page).getByRole('button').first().focus();
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  await expect(profileKeys(page)).toHaveCount(LEGACY_KEYS.length + 2);
});

test('extra keys page: a custom key records keys, takes a label and can be edited', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  const sequence = picker(page).getByTestId('sequence').locator('> span');
  const save = picker(page).getByRole('button', { name: 'Save', exact: true });
  await page.getByTestId('add-key').click();
  await picker(page).getByRole('button', { name: 'Custom Key', exact: true }).click();
  await expect(save).toBeDisabled();

  // on-screen keys, a one-shot modifier and typed keys; Backspace takes the last one off
  await pickerKey(page, 'Esc').click();
  await pickerKey(page, 'Shift').click();
  await pickerKey(page, ':').click();
  await expect(pickerKey(page, ';')).toBeVisible();
  await page.waitForTimeout(120);
  await page.keyboard.type('wqx');
  await expect(sequence).toHaveText(['Esc', ':', 'w', 'q', 'x']);
  await picker(page).getByRole('button', { name: 'Remove Last Key' }).click();
  await page.mouse.move(0, 0);
  await pickerKey(page, 'Enter').click();
  await expect(sequence).toHaveText(['Esc', ':', 'w', 'q', 'Enter']);
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('settings-extra-keys-custom.png');

  // typing in the label field doesn't add keys
  await picker(page).locator('input').click();
  await page.keyboard.type('save');
  await expect(sequence).toHaveCount(5);
  await save.click();
  await expect(picker(page)).toHaveCount(0);
  await expect(profileKeys(page).last()).toHaveText('save');
  const SAVE = { label: 'save', keys: ['esc', ':', 'w', 'q', 'enter'] };
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated([...LEGACY_KEYS, SAVE])]);

  // a key from before profiles opens as the keys it sends; without a label it is named after them
  await keyButton(page, 'q!').click();
  await menuItem(page, 'Edit').click();
  await expect(sequence).toHaveText([':', 'q', '!', 'Enter']);
  await picker(page).locator('input').fill('');
  await save.click();
  await expect(keyButton(page, ':q! Enter')).toHaveCount(1);

  // a plain key is replaced by the picked one, in place
  await keyButton(page, 'Esc').click();
  await menuItem(page, 'Edit').click();
  await pickerKey(page, 'F1').click();
  await expect(profileKeys(page).first()).toHaveText('F1');
  expect((await lastSaved(page))!.extra_keys_profiles).toEqual([DEFAULT, migrated(
    ['f1', ...LEGACY_KEYS.slice(1, 14), { label: ':q! Enter', keys: [':', 'q', '!', 'enter'] }, LEGACY_KEYS[15], SAVE])]);
});

test('extra keys page: a new profile starts empty', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  const create = page.getByRole('dialog').getByRole('button', { name: 'Create' });
  await settingRow(page, 'Profile').getByRole('button', { name: 'New Profile' }).click();
  await expect(page.getByRole('dialog').locator('input')).toHaveValue('Profile 3');
  await page.getByRole('dialog').locator('input').fill(' ');
  await expect(create).toBeDisabled();
  await page.getByRole('dialog').locator('input').fill('Emacs');
  await create.click();
  await expect(settingRow(page, 'Profile').locator('.DialogDropDown')).toHaveText('Emacs');
  await expect(profileKeys(page)).toHaveCount(0);
  await page.getByTestId('add-key').click();
  await page.keyboard.press('Control+x');
  await expect(profileKeys(page)).toHaveText(['^X']);
  expect(await lastSaved(page)).toEqual({
    extra_keys_profiles: [DEFAULT, migrated(LEGACY_KEYS), { name: 'Emacs', keys: ['ctrl+x'] }], extra_keys_profile: 2,
  });
});

test('extra keys page: duplicate, rename, switch and delete profiles', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  const current = settingRow(page, 'Profile').locator('.DialogDropDown');
  await profileAction(page, 'Duplicate');
  await expect(current).toHaveText('Profile 3');
  const MIGRATED = migrated(LEGACY_KEYS);
  expect(await lastSaved(page)).toEqual({
    extra_keys_profiles: [DEFAULT, MIGRATED, { name: 'Profile 3', keys: LEGACY_KEYS }], extra_keys_profile: 2,
  });

  // a change to the copy leaves the original alone
  await keyButton(page, 'q!').click();
  await menuItem(page, 'Remove').click();
  await profileAction(page, 'Rename');
  await page.getByRole('dialog').locator('input').fill('Vim');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(current).toHaveText('Vim');
  const VIM = { name: 'Vim', keys: LEGACY_KEYS.filter((k) => typeof k === 'string' || k.label !== 'q!') };
  expect(await lastSaved(page)).toEqual({ extra_keys_profiles: [DEFAULT, MIGRATED, VIM], extra_keys_profile: 2 });

  await choose(page, 'Profile', 'Migrated');
  await expect(keyButton(page, 'q!')).toHaveCount(1);
  expect((await lastSaved(page))!.extra_keys_profile).toBe(1);

  await choose(page, 'Profile', 'Vim');
  await profileAction(page, 'Delete');
  await expect(page.getByRole('dialog')).toContainText('Delete "Vim"?');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(current).toHaveText('Migrated');
  expect(await lastSaved(page)).toEqual({ extra_keys_profiles: [DEFAULT, MIGRATED], extra_keys_profile: 1 });

  // the last profile can't be deleted
  await profileAction(page, 'Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(current).toHaveText('Default');
  await settingRow(page, 'Profile').getByRole('button', { name: 'Profile Options' }).click();
  await expect(menuItem(page, 'Delete')).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__harness.backend.config.extra_keys_profiles)).toEqual([DEFAULT]);
});

test('extra keys page: saved profiles load as saved', async ({ page }) => {
  const profiles = [{ name: 'Shell', keys: ['esc', 'ctrl+c'] }, { name: 'Vim', keys: ['esc', ':', 'alt+x', 'f5'] }];
  await page.goto(harnessUrl('extrakeys', { config: { extra_keys: true, extra_keys_profiles: profiles, extra_keys_profile: 1 } }));
  await expect(settingRow(page, 'Extra Keys').getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await expect(settingRow(page, 'Profile').locator('.DialogDropDown')).toHaveText('Vim');
  // the old custom keys are not read once there are profiles
  await expect(profileKeys(page)).toHaveText(['Esc', ':', 'M-x', 'F5']);
});

test('acknowledgement page: projects, source code and contributors', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await page.getByRole('button', { name: 'Acknowledgement', exact: true }).click();
  await expect(page.getByRole('listitem')).toHaveText([/^Xterm\.js/, /^Alex4386/, /^Gadgetoid/, /^jadaml/]);
  await expect(page.getByTestId('source-qr')).toBeVisible();
  await expect(page).toHaveScreenshot('settings-acknowledgement.png');
});
