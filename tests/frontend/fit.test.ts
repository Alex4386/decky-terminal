import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraKeysShown, pagePadding, terminalSize } from '../../src/common/fit.ts';

const base = { extra_keys: false, handheld_mode: false, extra_keys_position: 'bottom', extra_keys_layout: 'row' } as const;
const keys = { ...base, extra_keys: true };
const handheld = { ...keys, handheld_mode: true };

test('terminalSize applies the column offset and fullscreen row', () => {
  assert.deepEqual(terminalSize({ cols: 80, rows: 24 }, 15, false, base), { cols: 82, rows: 24 });
  assert.deepEqual(terminalSize({ cols: 80, rows: 24 }, 15, true, base), { cols: 78, rows: 23 });
});

test('extra-keys rows are only subtracted when padding does not cover them', () => {
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, false, keys).rows, 24);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, true, keys).rows, 23);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, false, handheld).rows, 21);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, true, handheld).rows, 20);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, false, { ...handheld, extra_keys_layout: 'grid' }).rows, 21);
});

test('side extra keys take no rows', () => {
  for (const extra_keys_position of ['left', 'right'] as const) {
    assert.deepEqual(terminalSize({ cols: 80, rows: 24 }, 15, false, { ...handheld, extra_keys_position }), { cols: 82, rows: 24 });
  }
});

test('terminalSize never returns a size xterm.resize rejects', () => {
  assert.deepEqual(terminalSize({ cols: 1, rows: 1 }, 15, true, handheld), { cols: 2, rows: 1 });
});

test('extra keys hide in fullscreen unless handheld mode', () => {
  assert.equal(extraKeysShown(base, false), false);
  assert.equal(extraKeysShown(keys, false), true);
  assert.equal(extraKeysShown(keys, true), false);
  assert.equal(extraKeysShown(handheld, true), true);
});

test('pagePadding reserves room for bottom extra keys only', () => {
  assert.equal(pagePadding(base, false), '11em');
  assert.equal(pagePadding(base, true), '7em');
  assert.equal(pagePadding(keys, false), '14em');
  assert.equal(pagePadding({ ...keys, extra_keys_layout: 'grid' }, false), '17em');
  assert.equal(pagePadding(keys, true), '7em');
  assert.equal(pagePadding({ ...keys, extra_keys_position: 'left' }, false), '11em');
  assert.equal(pagePadding({ ...keys, extra_keys_position: 'right', extra_keys_layout: 'grid' }, false), '11em');
});

test('handheld mode keeps the keyboard area whatever the extra keys layout', () => {
  for (const extra_keys_layout of ['row', 'grid'] as const) {
    for (const extra_keys_position of ['bottom', 'left', 'right'] as const) {
      const config = { ...handheld, extra_keys_layout, extra_keys_position };
      assert.equal(pagePadding(config, false), 'calc(8.5em + 238px)');
      assert.equal(pagePadding(config, true), 'calc(4.5em + 238px)');
    }
  }
});
