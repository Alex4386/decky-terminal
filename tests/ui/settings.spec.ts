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

test('settings page: sections in order, every row, fork credits', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await expect(page.getByRole('button', { name: 'Reset to defaults' })).toBeVisible();

  const sections = page.locator('.dt-SidebarContent .DialogControlsSection');
  await expect(sections.locator('.DialogControlsSectionHeader')).toHaveText(SETTINGS_GROUPS.map((g) => g.title));
  await expect(sections.locator('.DialogBodyText')).toHaveText(SETTINGS_GROUPS.map((g) => g.subtitle));
  for (const [i, group] of SETTINGS_GROUPS.entries()) {
    await expect(sections.nth(i).locator('.gamepaddialog_FieldLabel'))
      .toHaveText(ROWS.filter((r) => r.group === group.id).map((r) => r.label));
  }

  // rows appear in ROWS order, each a stock field with its description and a control
  await expect(page.locator('.dt-SidebarContent .gamepaddialog_FieldLabel')).toHaveText(ROWS.map((r) => r.label));
  for (const row of ROWS) {
    const item = settingRow(page, row.label);
    // the fork credit is the description's last line
    await expect(item.locator('.gamepaddialog_FieldDescription')).toHaveText(row.description + (row.source ? `From ${row.source}'s fork` : ''));
    const control = { toggle: '[role=switch]', shell: '.DialogDropDown', select: '.DialogDropDown', text: 'input', number: 'input' }[row.kind];
    await expect(item.locator(control)).toHaveCount(1);
    if (row.source) await expect(item.getByText(`From ${row.source}'s fork`, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/^From .*'s fork$/)).toHaveCount(ROWS.filter((r) => r.source).length);

  // the fixed footer would land mid-page in a full-page capture
  await page.addStyleTag({ content: '#steam-footer { display: none }' });
  await expect(page).toHaveScreenshot('settings.png', { fullPage: true });
});

test('settings page: a toggle writes the config', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  const row = settingRow(page, 'Enable Extra keys');
  await row.getByRole('switch').click();
  await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect(await calls(page)).toContainEqual(['append_config', { extra_keys: true }]);
});

test('settings page: reset modal', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Reset to defaults');
  await expect(dialog).toContainText('This resets every Decky Terminal setting, including custom keys.');
  await expect(page).toHaveScreenshot('settings-reset-modal.png');

  await dialog.getByRole('button', { name: 'Reset' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await calls(page)).map(([r]) => r)).toContain('reset_config');
});

test('settings page: dropdowns write the chosen option', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await choose(page, 'Default Shell', '/usr/bin/zsh');
  await choose(page, 'Extra Keys Position', 'Right');
  await choose(page, 'Terminal I/O', 'Decky events');
  // dropdowns save at once, one call each
  expect(await savedConfig(page)).toEqual([
    { default_shell: '/usr/bin/zsh' }, { extra_keys_position: 'right' }, { io_transport: 'decky' },
  ]);
  await expect(settingRow(page, 'Extra Keys Position').locator('.DialogDropDown')).toHaveText('Right');
});

test('settings page: number fields drop invalid input and save debounced', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  const fontSize = settingRow(page, 'Font Size').locator('input');
  for (const bad of ['abc', '0', '-3']) {
    await fontSize.fill(bad);
    await expect(fontSize).toHaveValue('');
  }
  await fontSize.fill('14');
  await expect(fontSize).toHaveValue('14');
  // the edits above land as one write with the last value
  await expect.poll(() => savedConfig(page), { timeout: 3000 }).toEqual([{ font_size: 14 }]);

  const scrollback = settingRow(page, 'Scrollback').locator('input');
  await expect(scrollback).toHaveValue('5000');
  await scrollback.fill('x');
  await expect(scrollback).toHaveValue('');
  await expect.poll(() => savedConfig(page), { timeout: 3000 }).toContainEqual({ scrollback: null });
});

test('settings page: text field saves when leaving the page before the debounce', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await settingRow(page, 'Font Family').locator('input').fill('Hack');
  expect(await savedConfig(page)).toEqual([]);
  // switching pages unmounts the settings page, which flushes the pending edit
  await page.getByRole('button', { name: 'Extra Keys', exact: true }).click();
  expect(await savedConfig(page)).toEqual([{ font_family: 'Hack' }]);
});

test('settings page: reset to defaults reloads the defaults', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { extra_keys: true } }));
  const toggle = settingRow(page, 'Enable Extra keys').getByRole('switch');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset' }).click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => (window as any).__harness.backend.config)).toEqual({});
});

test('settings page: cancelling reset keeps the config', async ({ page }) => {
  await page.goto(harnessUrl('settings', { config: { extra_keys: true } }));
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(settingRow(page, 'Enable Extra keys').getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect((await calls(page)).map(([r]) => r)).not.toContain('reset_config');
});

test('extra keys page: add and delete a key', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  // a key row: Label and Sends fields plus the delete button
  const rows = page.locator('.dt-SidebarContent .DialogControlsSection > div:has(input)');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Add Key' }).click();
  await expect(rows).toHaveCount(3);
  await rows.nth(2).locator('input').nth(0).fill('ls');
  await rows.nth(2).locator('input').nth(1).fill('ls\\r');
  // the Sends description spells out control characters
  await expect(rows.nth(2).getByText('l s 0x0d', { exact: true })).toBeVisible();

  await rows.nth(0).getByRole('button').click(); // delete "q!"
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('input').nth(0)).toHaveValue('tmux');
  await expect.poll(() => savedConfig(page), { timeout: 3000 }).toEqual([
    { custom_keys: [{ label: 'tmux', send: '^B' }, { label: 'ls', send: 'ls\\r' }] },
  ]);
});

test('extra keys page: custom keys', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await expect(page.getByText('Custom Keys', { exact: true })).toBeVisible();
  await expect(page.locator('.dt-SidebarContent input')).toHaveCount(4);
  await expect(page.getByText('0x02', { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot('settings-extra-keys.png');
});
