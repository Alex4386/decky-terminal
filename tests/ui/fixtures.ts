import { test as base, expect, Page } from '@playwright/test';

// Fails any test whose page logs console.error or throws.
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await use(errors);
    expect(errors, 'console errors / page errors').toEqual([]);
  }, { auto: true }],
});
export { expect };

// the project picks the @decky/ui flavour the mock imitates (playwright.config.ts)
export const harnessUrl = (page: string, extra: Record<string, unknown> = {}) => {
  const params = new URLSearchParams({ page, dfl: String(test.info().project.metadata.dfl) });
  for (const [k, v] of Object.entries(extra)) params.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  return '/?' + params.toString();
};

// [route, ...args] of every fake-backend call so far
export const calls = (page: Page) => page.evaluate(() => (window as any).__harness.calls as [string, ...any[]][]);

export const sentInput = async (page: Page) =>
  (await calls(page)).filter(([route]) => route === 'send_terminal_input').map(([, , data]) => data as string);

// Navigation calls (Navigate, CloseSideMenus, ...; Router.* on the 4.x fallback) recorded by the @decky/ui mock
export const navigations = (page: Page) => page.evaluate(() => (window as any).__harness.navigations as unknown[][]);

// patches of every append_config call so far
export const savedConfig = async (page: Page) =>
  (await calls(page)).filter(([route]) => route === 'append_config').map(([, patch]) => patch as Record<string, unknown>);
