import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terminalSize } from '../../src/common/fit.ts';

const plain = { extra_keys: false, handheld_mode: false };

test('terminalSize applies the column offset and fullscreen row', () => {
  assert.deepEqual(terminalSize({ cols: 80, rows: 24 }, 15, false, plain), { cols: 82, rows: 24 });
  assert.deepEqual(terminalSize({ cols: 80, rows: 24 }, 15, true, plain), { cols: 78, rows: 23 });
});

test('extra-keys rows are only subtracted when padding does not cover them', () => {
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, false, { extra_keys: true, handheld_mode: false }).rows, 24);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, true, { extra_keys: true, handheld_mode: false }).rows, 23);
  assert.equal(terminalSize({ cols: 80, rows: 24 }, 15, false, { extra_keys: true, handheld_mode: true }).rows, 21);
});

test('terminalSize never returns a size xterm.resize rejects', () => {
  assert.deepEqual(terminalSize({ cols: 1, rows: 1 }, 15, true, { extra_keys: true, handheld_mode: true }), { cols: 2, rows: 1 });
});
