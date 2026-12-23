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
  expect(await page.evaluate(() => (window as any).__harness.navigations)).toEqual([['Navigate', '/terminals/term-1'], ['CloseSideMenus']]);
});

// #27: under 5.x (Loader 4) the mock's Router does nothing (a test guard, not 5.x behaviour), so this only passes through Navigation
test('side panel: Add Terminal creates one and opens it', async ({ page }) => {
  await page.goto(harnessUrl('panel'));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  // a new terminal has no title yet, so the panel shows its id
  await expect(page.getByRole('button', { name: 'term-3', exact: true })).toBeVisible();
  expect((await calls(page)).map(([r]) => r)).toContain('create_terminal');
  await expect.poll(() => navigations(page)).toEqual([['Navigate', '/terminals/term-3'], ['CloseSideMenus']]);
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
  // the cog in the loader's title bar, after its back button
  await page.locator('.quickaccessmenu_Title').getByRole('button').nth(1).click();
  expect(await navigations(page)).toEqual([['Navigate', '/decky-terminal/settings'], ['CloseSideMenus']]);
});

test('side panel: falls back to Router when Navigation is empty', async ({ page }) => {
  // 4.x, where Router still navigates; @decky/ui leaves Navigation empty if its setup threw
  await page.goto(harnessUrl('panel', { dfl: '4', navigation: 'missing' }));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  await expect.poll(() => navigations(page)).toEqual([['Router.Navigate', '/terminals/term-3'], ['Router.CloseSideMenus']]);
});

// #27: a backend that failed to start never answers
test('side panel: Add Terminal reports a backend that does not respond', async ({ page, errors }) => {
  await page.clock.install();
  await page.goto(harnessUrl('panel'));
  await expect(page.getByRole('button', { name: 'bash', exact: true })).toBeVisible();
  await page.evaluate(() => (window as any).__harness.backend.hanging.push('create_terminal'));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  await page.clock.runFor(11000);
  await expect.poll(() => page.evaluate(() => (window as any).__harness.toasts)).toEqual([
    { title: 'Decky Terminal', body: 'Could not add a terminal: the plugin backend is not responding' },
  ]);
  expect(errors).toEqual([expect.stringContaining('add a terminal failed')]);
  errors.length = 0;
});

test('side panel: a failing Add Terminal shows a toast', async ({ page, errors }) => {
  await page.goto(harnessUrl('panel'));
  await page.evaluate(() => (window as any).__harness.backend.failing.push('create_terminal'));
  await page.getByRole('button', { name: 'Add Terminal' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__harness.toasts)).toEqual([
    { title: 'Decky Terminal', body: 'Could not add a terminal: fake backend: create_terminal failed' },
  ]);
  expect(await navigations(page)).toEqual([]);
  // logged on purpose; the fixture fails on any other console error
  expect(errors).toEqual([expect.stringContaining('add a terminal failed')]);
  errors.length = 0;
});
