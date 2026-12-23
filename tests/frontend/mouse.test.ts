import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellAt, encodeWheel, isMouseEncoding, pixelAt, wheelArrows, wheelStep } from '../../src/common/mouse.ts';

const at = { col: 5, row: 3, x: 41, y: 37, shift: false, alt: false, ctrl: false };

test('wheelStep: one step per notch, small deltas accumulate', () => {
  assert.deepEqual(wheelStep(0, -120, 0), { step: -1, remainder: 0 });
  assert.deepEqual(wheelStep(0, 1, 1), { step: 0, remainder: 20 });
  assert.deepEqual(wheelStep(0, 3, 1), { step: 1, remainder: 0 });
  assert.deepEqual(wheelStep(0, 1, 2), { step: 1, remainder: 0 });
  let r = 0;
  for (const d of [20, 20]) {
    const s = wheelStep(r, d, 0);
    assert.equal(s.step, 0);
    r = s.remainder;
  }
  assert.deepEqual(wheelStep(r, 20, 0), { step: 1, remainder: 0 });
  // opposite deltas subtract from the accumulated distance
  assert.deepEqual(wheelStep(30, -10, 0), { step: 0, remainder: 20 });
});

test('SGR and SGR-pixel reports, with modifier bits', () => {
  assert.deepEqual(encodeWheel('SGR', { ...at, up: true }), { data: '\x1b[<64;5;3M', binary: false });
  assert.deepEqual(encodeWheel('SGR', { ...at, up: false, shift: true, alt: true, ctrl: true }), { data: '\x1b[<93;5;3M', binary: false });
  assert.deepEqual(encodeWheel('SGR_PIXELS', { ...at, up: false }), { data: '\x1b[<65;41;37M', binary: false });
});

test('X10 reports are binary and dropped past cell 223', () => {
  assert.deepEqual(encodeWheel('DEFAULT', { ...at, up: true }), { data: '\x1b[M' + String.fromCharCode(96, 37, 35), binary: true });
  assert.equal(encodeWheel('DEFAULT', { ...at, up: true, col: 223 })?.data.charCodeAt(4), 255);
  assert.equal(encodeWheel('DEFAULT', { ...at, up: true, col: 224 }), null);
});

test('isMouseEncoding only accepts xterm encodings', () => {
  assert.ok(isMouseEncoding('SGR'));
  assert.ok(!isMouseEncoding(undefined));
  assert.ok(!isMouseEncoding('URXVT'));
});

test('wheelArrows honours application cursor mode', () => {
  assert.equal(wheelArrows(true, false), '\x1b[A\x1b[A\x1b[A');
  assert.equal(wheelArrows(false, true, 1), '\x1bOB');
});

test('cellAt is 1-based and clamped', () => {
  assert.equal(cellAt(0, 800, 80), 1);
  assert.equal(cellAt(15, 800, 80), 2);
  assert.equal(cellAt(799, 800, 80), 80);
  assert.equal(cellAt(900, 800, 80), 80);
  assert.equal(cellAt(-5, 800, 80), 1);
});

test('pixelAt is 0-based and clamped, like xterm.js SGR-pixel reports', () => {
  assert.equal(pixelAt(0, 800), 0);
  assert.equal(pixelAt(40.7, 800), 40);
  assert.equal(pixelAt(-3, 800), 0);
  assert.equal(pixelAt(800, 800), 799);
});
