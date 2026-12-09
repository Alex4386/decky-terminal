import { test, expect, harnessUrl, calls } from './fixtures';
import { ROWS, SETTINGS_GROUPS } from '../../src/common/settings_rows';

test('settings page: sections in order, every row, fork credits', async ({ page }) => {
  await page.goto(harnessUrl('settings'));
  await expect(page.getByRole('button', { name: 'Reset to defaults' })).toBeVisible();

  const titles = page.locator('.dt-SidebarContent .dt-PanelSectionTitle');
  await expect(titles).toHaveText(SETTINGS_GROUPS.map((g) => g.title));
  for (const group of SETTINGS_GROUPS) {
    const header = page.locator('.dt-SidebarContent .dt-PanelSectionTitle', { hasText: group.title }).locator('..');
    await expect(header.locator('.dt-Label')).toHaveText(group.subtitle);
  }

  // rows appear in ROWS order, each with its description and a control
  await expect(page.locator('.dt-SidebarContent .dt-Text')).toHaveText(ROWS.map((r) => r.label));
  for (const row of ROWS) {
    const item = page.locator('.dt-SidebarContent .dt-Text', { hasText: row.label }).locator('../..');
    await expect(item.getByText(row.description, { exact: true })).toBeVisible();
    const control = { toggle: 'button[role=switch]', shell: 'select', select: 'select', text: 'input', number: 'input' }[row.kind];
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
  const row = page.locator('.dt-SidebarContent .dt-Text', { hasText: 'Enable Extra keys' }).locator('../..');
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

test('extra keys page: custom keys', async ({ page }) => {
  await page.goto(harnessUrl('extrakeys'));
  await expect(page.getByText('Custom Keys', { exact: true })).toBeVisible();
  await expect(page.locator('.dt-SidebarContent input')).toHaveCount(4);
  await expect(page.getByText('0x02', { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot('settings-extra-keys.png');
});
