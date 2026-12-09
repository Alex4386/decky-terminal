import { test, expect, harnessUrl } from './fixtures';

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
