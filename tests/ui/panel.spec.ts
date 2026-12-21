import { test, expect, harnessUrl, calls, navigations } from './fixtures';

test('side panel: two terminals, external marked', async ({ page }) => {
  await page.goto(harnessUrl('panel'));
  await expect(page.getByRole('button', { name: 'Add Terminal' })).toBeVisible();
  await expect(page.getByText('Active Terminals')).toBeVisible();
  // exited terminals stay listed until removed
  await expect(page.getByRole('button', { name: 'bash', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'build log (external)' })).toBeVisible();
  await expect(page).toHaveScreenshot('panel.png');

  await page.getByRole('button', { name: 'bash', exact: true }).click();
  expect(await page.evaluate(() => (window as any).__harness.navigations)).toEqual([['CloseSideMenus'], ['Navigate', '/terminals/term-1']]);
});

test('side panel: Add Terminal creates one and opens it', async ({ page }) => {
  await page.goto(harnessUrl('panel'));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  // a new terminal has no title yet, so the panel shows its id
  await expect(page.getByRole('button', { name: 'term-3', exact: true })).toBeVisible();
  expect((await calls(page)).map(([r]) => r)).toContain('create_terminal');
  await expect.poll(() => navigations(page)).toEqual([['CloseSideMenus'], ['Navigate', '/terminals/term-3']]);
});

test('side panel: Add Terminal stays in the panel with Open New Terminals off', async ({ page }) => {
  await page.goto(harnessUrl('panel', { config: { open_terminal_on_create: false } }));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  await expect(page.getByRole('button', { name: 'term-3', exact: true })).toBeVisible();
  await expect.poll(async () => (await calls(page)).filter(([r]) => r === 'get_config').length).toBe(1);
  expect(await navigations(page)).toEqual([]);
});

test('side panel: remove a terminal', async ({ page }) => {
  await page.goto(harnessUrl('panel'));
  const bash = page.getByRole('button', { name: 'bash', exact: true });
  // the remove button sits next to the terminal's button
  await bash.locator('..').getByRole('button').nth(1).click();
  await expect(bash).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'build log (external)' })).toBeVisible();
  expect(await calls(page)).toContainEqual(['remove_terminal', 'term-1']);
  expect(await navigations(page)).toEqual([]);
});

test('side panel: settings cog opens the settings page', async ({ page }) => {
  await page.goto(harnessUrl('panel'));
  // the icon-only button beside Add Terminal
  await page.getByRole('button', { name: 'Add Terminal' }).locator('..').getByRole('button').nth(1).click();
  expect(await navigations(page)).toEqual([['CloseSideMenus'], ['Navigate', '/decky-terminal/settings']]);
});
