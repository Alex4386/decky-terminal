import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNCTION_KEYS, SHIFT_TAB, applyModifiers, arrowKey, decodeKeySequence, isFocusReport, isShiftEnter, parseCustomKeys } from '../../src/common/keys.ts';

const alt = () => ({ ctrl: false, alt: true });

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

test('function keys use xterm-256color sequences', () => {
  assert.deepEqual(FUNCTION_KEYS.slice(0, 4), ['\x1bOP', '\x1bOQ', '\x1bOR', '\x1bOS']);
  assert.equal(FUNCTION_KEYS[4], '\x1b[15~');
  assert.equal(FUNCTION_KEYS[11], '\x1b[24~');
  assert.equal(FUNCTION_KEYS.length, 12);
});

test('arrowKey honors application cursor mode', () => {
  assert.equal(arrowKey('A', false), '\x1b[A');
  assert.equal(arrowKey('D', true), '\x1bOD');
});

test('applyModifiers uses xterm modifier params for cursor and function keys', () => {
  const ctrl = { ctrl: true, alt: false };
  const alt = { ctrl: false, alt: true };
  const both = { ctrl: true, alt: true };
  assert.equal(applyModifiers('\x1b[D', ctrl), '\x1b[1;5D');
  assert.equal(applyModifiers('\x1bOD', ctrl), '\x1b[1;5D');
  assert.equal(applyModifiers('\x1b[A', alt), '\x1b[1;3A');
  assert.equal(applyModifiers('\x1b[C', both), '\x1b[1;7C');
  assert.equal(applyModifiers('\x1bOP', ctrl), '\x1b[1;5P');
  assert.equal(applyModifiers('\x1b[15~', alt), '\x1b[15;3~');
  assert.equal(applyModifiers('\x1b[A', { ctrl: false, alt: false }), '\x1b[A');
});

test('applyModifiers on other soft keys', () => {
  assert.equal(applyModifiers('\x1b', alt()), '\x1b\x1b');
  assert.equal(applyModifiers('\x1b', { ctrl: true, alt: false }), '\x1b');
  assert.equal(applyModifiers('\t', alt()), '\x1b\t');
  assert.equal(applyModifiers(SHIFT_TAB, alt()), '\x1b\x1b[Z');
  assert.equal(applyModifiers('\x03', alt()), '\x1b\x03');
  assert.equal(applyModifiers(':wq\r', { ctrl: true, alt: false }), ':wq\r');
});

test('isShiftEnter matches only plain Shift+Enter', () => {
  const key = { key: 'Enter', shiftKey: true, ctrlKey: false, altKey: false, metaKey: false };
  assert.equal(isShiftEnter(key), true);
  assert.equal(isShiftEnter({ ...key, shiftKey: false }), false);
  assert.equal(isShiftEnter({ ...key, ctrlKey: true }), false);
  assert.equal(isShiftEnter({ ...key, key: 'a' }), false);
});

test('isFocusReport matches only focus in/out reports', () => {
  assert.equal(isFocusReport('\x1b[I'), true);
  assert.equal(isFocusReport('\x1b[O'), true);
  assert.equal(isFocusReport('\x1bOA'), false);
  assert.equal(isFocusReport('I'), false);
});
