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
  const keys = [...document.querySelectorAll('[data-testid="extra-keys"] .DialogButton')];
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
  await expect(page.getByRole('status')).toHaveText('Shell exited (0)');
  // input is dropped once the shell is gone
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type('ls');
  expect(await sentInput(page)).toEqual([]);
  await expect(page).toHaveScreenshot('terminal-exited.png');
});

test('terminal not found', async ({ page }) => {
  await page.goto(harnessUrl('terminal', { terminal: 'missing' }));
  await expect(page.locator('.xterm-rows')).toContainText('Terminal Not Found');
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

const lastResize = async (page: Page) => {
  const [, , rows, cols] = (await calls(page)).filter(([r]) => r === 'change_terminal_window_size').pop()!;
  return { rows: rows as number, cols: cols as number };
};
const emit = (page: Page, event: string, ...args: unknown[]) =>
  page.evaluate(([event, args]) => (window as any).__harness.emit(event, ...args), [event, args] as const);
const typeInTerminal = async (page: Page, text: string) => {
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type(text);
};

test('soft Ctrl and Alt latch for one key, then clear', async ({ page }) => {
  await openTerminal(page, { extra_keys: true });
  const ctrl = page.getByTestId('extra-keys').getByRole('button', { name: 'Ctrl', exact: true });
  const alt = page.getByTestId('extra-keys').getByRole('button', { name: 'Alt', exact: true });
  // latched keys are drawn inverted (inline style; hover looks the same, so not the computed color)
  const latched = /background: white/;
  await ctrl.click();
  await expect(ctrl).toHaveAttribute('style', latched);
  await typeInTerminal(page, 'c');
  await expect(ctrl).not.toHaveAttribute('style', latched);
  await alt.click();
  await expect(alt).toHaveAttribute('style', latched);
  await typeInTerminal(page, 'x');
  await expect(alt).not.toHaveAttribute('style', latched);
  await typeInTerminal(page, 'y');
  expect(await sentInput(page)).toEqual(['\x03', '\x1bx', 'y']);

  // tapping a latched modifier again releases it without sending anything
  await ctrl.click();
  await ctrl.click();
  await expect(ctrl).not.toHaveAttribute('style', latched);
  await typeInTerminal(page, 'z');
  await expect.poll(() => sentInput(page)).toEqual(['\x03', '\x1bx', 'y', 'z']);
});

test('custom keys from the Extra Keys page show up and send their sequence', async ({ page }) => {
  // what "extra keys page: add and delete a key" saves
  await openTerminal(page, { extra_keys: true, custom_keys: [{ label: 'tmux', send: '^B' }, { label: 'ls', send: 'ls\\r' }] });
  const keys = page.getByTestId('extra-keys');
  await expect(keys.getByRole('button', { name: 'q!', exact: true })).toHaveCount(0);
  await keys.getByRole('button', { name: 'ls', exact: true }).click();
  await keys.getByRole('button', { name: 'tmux', exact: true }).click();
  await expect.poll(() => sentInput(page)).toEqual(['ls\r', '\x02']);
});

test('fullscreen button gives the terminal more rows, exit gives them back', async ({ page }) => {
  await openTerminal(page, { extra_keys: true });
  const normal = await lastResize(page);
  await page.getByTestId('terminal-fullscreen').click();
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await expect(page.getByTestId('extra-keys')).toHaveCount(0);
  await expect.poll(async () => (await lastResize(page)).rows).toBeGreaterThan(normal.rows);
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect(page.getByTestId('extra-keys')).toBeVisible();
  await expect.poll(() => lastResize(page)).toEqual(normal);
});

test('window resize refits and sends the new size', async ({ page }) => {
  await openTerminal(page);
  const before = await lastResize(page);
  await page.setViewportSize({ width: 960, height: 600 });
  await expect.poll(async () => (await lastResize(page)).cols).toBeLessThan(before.cols);
  const after = await lastResize(page);
  expect(after.rows).toBeLessThan(before.rows);
  expect(await page.evaluate(() => document.querySelectorAll('.xterm-rows > div').length)).toBe(after.rows);
});

// Steam opens its on-screen keyboard when a text field is clicked; the page clicks a hidden one
const watchOskInput = (page: Page) => page.evaluate(() => {
  (window as any).oskClicks = 0;
  document.querySelector('input.DialogTextInputBase')!.addEventListener('click', () => { (window as any).oskClicks++; });
});
const oskClicks = (page: Page) => page.evaluate(() => (window as any).oskClicks as number);
const terminalFocused = (page: Page) => page.evaluate(() => document.activeElement?.classList.contains('xterm-helper-textarea'));

test('keyboard button and tapping the terminal open the on-screen keyboard', async ({ page }) => {
  await openTerminal(page);
  await watchOskInput(page);
  await page.locator('h1').locator('..').getByRole('button').nth(1).click(); // after the menu button
  await expect.poll(() => oskClicks(page)).toBe(1);
  // and the terminal gets focus back, so OSK keys reach it
  await expect.poll(() => terminalFocused(page)).toBe(true);
  await page.locator('.xterm-screen').click();
  await expect.poll(() => oskClicks(page)).toBe(2);
});

test('Disable Virtual Keyboard: the button only focuses the terminal', async ({ page }) => {
  await openTerminal(page, { disable_virtual_keyboard: true });
  await watchOskInput(page);
  await page.locator('.xterm-helper-textarea').blur();
  await page.locator('h1').locator('..').getByRole('button').nth(1).click(); // after the menu button
  await expect.poll(() => terminalFocused(page)).toBe(true);
  await page.locator('.xterm-screen').click();
  expect(await oskClicks(page)).toBe(0);
});

test('OSC 0 title updates the header', async ({ page }) => {
  await openTerminal(page);
  await emit(page, 'terminal_output#term-1', '\x1b]0;vim notes.txt\x07');
  await expect(page.locator('h1')).toHaveText('vim notes.txt');
});

test('shell exit while fullscreen: leaves fullscreen and shows the exit status', async ({ page }) => {
  await openTerminal(page, {}, { fullscreen: '1' });
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await emit(page, 'terminal_exit#term-1', 130);
  await expect(page.getByRole('status')).toHaveText('Shell exited (130)');
  // fullscreen stays off and typing is dropped
  await page.getByTestId('terminal-fullscreen').click();
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toHaveCount(0);
  await typeInTerminal(page, 'ls');
  expect(await sentInput(page)).toEqual([]);
});

test('terminal removed from the side panel while open', async ({ page }) => {
  await openTerminal(page);
  await page.evaluate(() => { (window as any).__harness.backend.terminals = []; });
  // the backend rejects the input; the page then finds the terminal gone
  await typeInTerminal(page, 'a');
  await expect(page.getByRole('status')).toHaveText('Shell exited (unknown)');
  await typeInTerminal(page, 'b');
  expect(await sentInput(page)).toEqual(['a']);
});

test('Capture Terminal Input: status button and Ctrl+Shift+F10 toggle capture', async ({ page }) => {
  await openTerminal(page, { capture_input: true });
  const status = page.getByRole('button', { name: /^(Input captured|Capture input)$/ });
  await expect(status).toHaveText('Input captured');
  await expect(page).toHaveScreenshot('terminal-capture-input.png');
  // captured: arrows go to the shell instead of moving Steam focus
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => sentInput(page)).toEqual(['\x1b[A']);
  await page.keyboard.press('Control+Shift+F10');
  await expect(status).toHaveText('Capture input');
  await status.click();
  await expect(status).toHaveText('Input captured');
});

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;
const resizeCount = async (page: Page) => (await calls(page)).filter(([r]) => r === 'change_terminal_window_size').length;
const twoFrames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test('menu button sits at the top left, also in fullscreen', async ({ page }) => {
  await openTerminal(page);
  const menu = await box(page, 'terminal-menu');
  const title = (await page.locator('h1').boundingBox())!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(title.x);
  expect(menu.y + menu.height).toBeLessThanOrEqual((await page.locator('.xterm-screen').boundingBox())!.y);

  await page.getByTestId('terminal-fullscreen').click();
  const exit = (await page.getByRole('button', { name: 'Exit fullscreen' }).boundingBox())!;
  const fullMenu = await box(page, 'terminal-menu');
  expect(fullMenu.x + fullMenu.width).toBeLessThanOrEqual(exit.x);
  expect(Math.abs(fullMenu.y - exit.y)).toBeLessThan(1);
});

test('menu drawer lies over the left of the terminal without resizing it', async ({ page }) => {
  await openTerminal(page);
  const before = { resizes: await resizeCount(page), size: await lastResize(page) };
  await page.getByTestId('terminal-menu').click();
  const drawer = await box(page, 'terminal-menu-drawer');
  const terminal = (await measure(page)).box;
  expect(Math.abs(drawer.x - terminal.left)).toBeLessThan(1);
  expect(Math.abs(drawer.y - terminal.top)).toBeLessThan(1);
  expect(Math.abs(drawer.height - terminal.height)).toBeLessThan(1);
  expect(drawer.width).toBeLessThan(terminal.width / 4);
  // Ctrl, Alt and Esc come first
  await expect(page.getByTestId('terminal-menu-drawer').getByRole('button').first()).toHaveText('Ctrl');
  await expect(page.getByTestId('terminal-menu-drawer').getByRole('button').nth(2)).toHaveText('Esc');
  await expect(page).toHaveScreenshot('terminal-menu.png');

  await page.getByTestId('terminal-menu').click();
  await expect(page.getByTestId('terminal-menu-drawer')).toHaveCount(0);
  await twoFrames(page);
  expect(await resizeCount(page)).toBe(before.resizes);
  expect(await lastResize(page)).toEqual(before.size);
});

test('menu drawer keys work with extra keys off and keep the drawer open', async ({ page }) => {
  await openTerminal(page, { extra_keys: false });
  await page.getByTestId('terminal-menu').click();
  const drawer = page.getByTestId('terminal-menu-drawer');
  await expect(page.getByTestId('extra-keys')).toHaveCount(0);
  const ctrl = drawer.getByRole('button', { name: 'Ctrl', exact: true });
  await ctrl.click();
  await expect(ctrl).toHaveAttribute('style', /background: white/);
  // focus goes back to the terminal, so the next typed key takes the modifier
  await expect.poll(() => terminalFocused(page)).toBe(true);
  await page.keyboard.type('c');
  await drawer.getByRole('button', { name: 'Esc', exact: true }).click();
  await expect.poll(() => sentInput(page)).toEqual(['\x03', '\x1b']);
  await expect(drawer).toBeVisible();
});

test('B closes the menu drawer and gives focus back to the terminal', async ({ page }) => {
  await openTerminal(page);
  await page.getByTestId('terminal-menu').click();
  await page.getByTestId('terminal-menu-drawer').getByRole('button', { name: 'Alt', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('terminal-menu-drawer')).toHaveCount(0);
  await expect.poll(() => terminalFocused(page)).toBe(true);
  expect(await sentInput(page)).toEqual([]);
});
