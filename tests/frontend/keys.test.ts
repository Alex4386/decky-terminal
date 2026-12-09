import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyModifiers, decodeKeySequence, parseCustomKeys } from '../../src/common/keys.ts';

test('decodeKeySequence handles caret and backslash notations', () => {
  assert.equal(decodeKeySequence('^C'), '\x03');
  assert.equal(decodeKeySequence('^['), '\x1b');
  assert.equal(decodeKeySequence('^?'), '\x7f');
  assert.equal(decodeKeySequence('\\e[A'), '\x1b[A');
  assert.equal(decodeKeySequence('\\x41\\u0042'), 'AB');
  assert.equal(decodeKeySequence('\\^X'), '^X');
  assert.equal(decodeKeySequence(':wq\\n'), ':wq\n');
});

test('applyModifiers maps ctrl and alt', () => {
  assert.equal(applyModifiers('c', { ctrl: true, alt: false }), '\x03');
  assert.equal(applyModifiers('x', { ctrl: false, alt: true }), '\x1bx');
  assert.equal(applyModifiers('ab', { ctrl: true, alt: false }), 'ab');
});

test('parseCustomKeys drops invalid entries', () => {
  assert.deepEqual(parseCustomKeys('nope'), []);
  assert.deepEqual(
    parseCustomKeys([{ label: 'X', send: '^X' }, { label: 1 }, null]),
    [{ label: 'X', send: '^X' }],
  );
});
