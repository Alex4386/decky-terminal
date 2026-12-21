import { Page } from '@playwright/test';
import { test, expect, harnessUrl, calls, sentInput } from './fixtures';

const VIEWPORT = { width: 1280, height: 800 };

const openTerminal = async (page: Page, config: Record<string, unknown> = {}, extra: Record<string, string> = {}) => {
  await page.goto(harnessUrl('terminal', { config, ...extra }));
  await expect(page.locator('.xterm-rows')).toContainText('tui done');
  // the page refits one frame after it connected; then the last resize sent is what xterm shows
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect.poll(async () => {
    const resizes = (await calls(page)).filter(([r]) => r === 'change_terminal_window_size');
    const [, , rows, cols] = resizes[resizes.length - 1];
    const shown = await page.evaluate(() => document.querySelectorAll('.xterm-rows > div').length);
    return shown === rows && cols > 0;
  }).toBe(true);
};

// Geometry of the terminal box, xterm's screen inside it, and the extra keys
const measure = (page: Page) => page.evaluate(() => {
  const rect = (el: Element | null) => { const r = el!.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const screen = document.querySelector('.xterm-screen')!;
  const box = screen.closest('.xterm')!.parentElement!;
  const rows = document.querySelectorAll('.xterm-rows > div').length;
  const keys = [...document.querySelectorAll('[data-testid="extra-keys"] .dt-DialogButton')];
  const scroller = (el: Element) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && !p.classList.contains('xterm-viewport')) return p;
    }
    return null;
  };
  return {
    box: rect(box), screen: rect(screen), rows, cellHeight: rect(screen).height / rows,
    keys: keys.map((k) => { const s = scroller(k); return { label: k.textContent, rect: rect(k), scroller: s && rect(s) }; }),
  };
});

const inside = (r: { left: number; top: number; right: number; bottom: number }, outer: { left: number; top: number; right: number; bottom: number }) =>
  r.left >= outer.left - 0.5 && r.top >= outer.top - 0.5 && r.right <= outer.right + 0.5 && r.bottom <= outer.bottom + 0.5;
// Game Mode's button-hint footer covers the bottom of the page, so nothing may sit under it
const FOOTER_HEIGHT = 40;
const VIEW = { left: 0, top: 0, right: VIEWPORT.width, bottom: VIEWPORT.height - FOOTER_HEIGHT };

// blank rows below the last xterm row that terminalSize() leaves on purpose
const checkLayout = async (page: Page, { keys = 0, blankRows = 0, minRows = 10, minCols = 60 } = {}) => {
  const m = await measure(page);
  const [, , rows, cols] = (await calls(page)).filter(([r]) => r === 'change_terminal_window_size').pop()!;
  expect(inside(m.box, VIEW), 'terminal inside the viewport, above the footer').toBe(true);
  // half a cell of slack for fractional glyph widths; a lost column is a whole cell
  expect(m.screen.right, 'xterm not clipped on the right').toBeLessThanOrEqual(m.box.right + m.screen.width / cols / 2);
  expect(m.box.bottom - m.screen.bottom, 'blank strip under the last row').toBeLessThan((blankRows + 1) * m.cellHeight);

  expect(rows).toBeGreaterThanOrEqual(minRows);
  expect(cols).toBeGreaterThanOrEqual(minCols);

  expect(m.keys.length, 'extra keys shown').toBe(keys);
  for (const key of m.keys) {
    // either on screen, or inside a scroll container that is on screen
    const ok = inside(key.rect, VIEW) || (key.scroller !== null && inside(key.scroller, VIEW));
    expect(ok, `extra key "${key.label}" reachable`).toBe(true);
  }
  return m;
};

test('default', async ({ page }) => {
  await openTerminal(page);
  await expect(page.locator('h1')).toHaveText('deck@steamdeck: ~');
  await checkLayout(page);
  await expect(page).toHaveScreenshot('terminal-default.png');
});

test('typing goes to the backend and echoes', async ({ page }) => {
  await openTerminal(page);
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type('uname -a');
  await expect(page.locator('.xterm-rows')).toContainText('uname -a');
  expect((await sentInput(page)).join('')).toBe('uname -a');
});

// 14 keys: Esc Tab ⇧Tab Fn ←↑↓→ ^C ^D ^R ^Z Ctrl Alt
const ALL_KEYS = 14;

test('extra keys: bottom row', async ({ page }) => {
  await openTerminal(page, { extra_keys: true });
  const m = await checkLayout(page, { keys: ALL_KEYS });
  for (const key of m.keys) expect(key.rect.top).toBeGreaterThanOrEqual(m.box.bottom);
  await expect(page).toHaveScreenshot('terminal-keys-bottom.png');
});

test('extra keys send the right sequences', async ({ page }) => {
  await openTerminal(page, { extra_keys: true });
  const keys = page.getByTestId('extra-keys');
  const key = (name: string) => keys.getByRole('button', { name, exact: true });
  await key('^C').click();
  await key('Fn').click();
  await key('F1').click();
  await keys.locator('button:has(svg)').nth(0).click(); // the chevron closes the function row
  await key('Ctrl').click();
  // the arrows are the first icon buttons in the row, Left first
  await keys.locator('button:has(svg)').nth(0).click();
  await expect.poll(() => sentInput(page)).toEqual(['\x03', '\x1bOP', '\x1b[1;5D']);
});

for (const position of ['left', 'right'] as const) {
  test(`extra keys: ${position} column`, async ({ page }) => {
    await openTerminal(page, { extra_keys: true, extra_keys_position: position });
    const m = await checkLayout(page, { keys: ALL_KEYS });
    for (const key of m.keys) {
      // the column sits beside the terminal, not over it
      if (position === 'left') expect(key.rect.right).toBeLessThanOrEqual(m.box.left + 0.5);
      else expect(key.rect.left).toBeGreaterThanOrEqual(m.box.right - 0.5);
    }
    await expect(page).toHaveScreenshot(`terminal-keys-${position}.png`);
  });
}

test('extra keys: right grid column', async ({ page }) => {
  await openTerminal(page, { extra_keys: true, extra_keys_position: 'right', extra_keys_layout: 'grid' });
  const m = await checkLayout(page, { keys: ALL_KEYS });
  for (const key of m.keys) expect(key.rect.left).toBeGreaterThanOrEqual(m.box.right - 0.5);
  await expect(page).toHaveScreenshot('terminal-keys-right-grid.png');
});

test('extra keys: bottom grid', async ({ page }) => {
  await openTerminal(page, { extra_keys: true, extra_keys_layout: 'grid' });
  const m = await checkLayout(page, { keys: ALL_KEYS });
  for (const key of m.keys) expect(key.rect.top).toBeGreaterThanOrEqual(m.box.bottom);
  await expect(page).toHaveScreenshot('terminal-keys-grid.png');
});

test('extra keys: grid + handheld mode', async ({ page }) => {
  await openTerminal(page, { extra_keys: true, extra_keys_layout: 'grid', handheld_mode: true });
  // terminalSize() drops 3 rows for bottom keys in handheld mode
  await checkLayout(page, { keys: ALL_KEYS, blankRows: 3 });
  await expect(page.getByText('Reserved for Virtual Keyboard')).toBeVisible();
  await expect(page).toHaveScreenshot('terminal-keys-grid-handheld.png');
});

test('fullscreen hides the header and extra keys', async ({ page }) => {
  await openTerminal(page, { extra_keys: true }, { fullscreen: '1' });
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(0);
  // terminalSize() drops a row in fullscreen
  await checkLayout(page, { keys: 0, blankRows: 1 });
  await expect(page).toHaveScreenshot('terminal-fullscreen.png');

  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect(page.locator('h1')).toBeVisible();
});

test('extra keys: nano and tab keys shown', async ({ page }) => {
  await openTerminal(page, { extra_keys: true, extra_keys_nano: true, extra_keys_tab: true });
  for (const label of ['Tab', '⇧Tab', '^O', '^X']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
  await checkLayout(page, { keys: ALL_KEYS + 2 });
  await expect(page).toHaveScreenshot('terminal-keys-nano-tab.png');
});

test('extra keys: nano and tab keys hidden', async ({ page }) => {
  await openTerminal(page, { extra_keys: true, extra_keys_nano: false, extra_keys_tab: false });
  for (const label of ['Tab', '⇧Tab', '^O', '^X']) await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
  await checkLayout(page, { keys: ALL_KEYS - 2 });
});

test('shell exited', async ({ page }) => {
  await openTerminal(page, {}, { terminal: 'exited' });
  await expect(page.getByRole('status')).toHaveText('Shell exited (0). Use Back to leave.');
  // input is dropped once the shell is gone
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type('ls');
  expect(await sentInput(page)).toEqual([]);
  await expect(page).toHaveScreenshot('terminal-exited.png');
});

test('terminal not found', async ({ page }) => {
  await page.goto(harnessUrl('terminal', { terminal: 'missing' }));
  await expect(page.locator('.xterm-rows')).toContainText('Terminal not found. Open it again from the side panel.');
  expect((await calls(page)).map(([r]) => r)).not.toContain('subscribe_terminal');
  await expect(page).toHaveScreenshot('terminal-not-found.png');
});

// Terminal.tsx reads xterm's private mouse encoding; if an upgrade moves it, the wheel falls back to xterm and reaches the screen
test('wheel sends SGR mouse reports when the app tracks the mouse', async ({ page }) => {
  await openTerminal(page, { custom_wheel_handling: true });
  await page.evaluate(() => {
    (window as any).__harness.emit('terminal_output#term-1', '\x1b[?1000h\x1b[?1006h');
    document.querySelector('.xterm-screen')!.addEventListener('wheel', () => { (window as any).wheelReachedXterm = true; });
  });
  const screen = await page.locator('.xterm-screen').boundingBox();
  await page.mouse.move(screen!.x + 5, screen!.y + 5);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await sentInput(page)).join('')).toBe('\x1b[<64;1;1M');
  expect(await page.evaluate(() => (window as any).wheelReachedXterm ?? false)).toBe(false);
});
