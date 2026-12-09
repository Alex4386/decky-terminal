import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNCTION_KEYS, KeyPressTracker, SHIFT_TAB, applyModifiers, arrowKey, capturesGamepadKey, decodeKeySequence, isFocusReport, isShiftEnter, keyToSequence, parseCustomKeys } from '../../src/common/keys.ts';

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

const press = (key: string, mods: Partial<{ shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) =>
  ({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...mods });

test('keyToSequence encodes navigation keys like xterm', () => {
  assert.equal(keyToSequence(press('ArrowUp'), false), '\x1b[A');
  assert.equal(keyToSequence(press('ArrowLeft'), true), '\x1bOD');
  assert.equal(keyToSequence(press('Home'), true), '\x1bOH');
  assert.equal(keyToSequence(press('End'), false), '\x1b[F');
  // modified cursor keys ignore application cursor mode
  assert.equal(keyToSequence(press('ArrowRight', { ctrlKey: true }), true), '\x1b[1;5C');
  assert.equal(keyToSequence(press('ArrowDown', { shiftKey: true, altKey: true }), false), '\x1b[1;4B');
  assert.equal(keyToSequence(press('Delete'), false), '\x1b[3~');
  assert.equal(keyToSequence(press('PageUp', { ctrlKey: true }), false), '\x1b[5;5~');
  assert.equal(keyToSequence(press('Insert'), false), '\x1b[2~');
  assert.equal(keyToSequence(press('PageDown'), false), '\x1b[6~');
  assert.equal(keyToSequence(press('Enter'), false), '\r');
  assert.equal(keyToSequence(press('Escape'), false), '\x1b');
  assert.equal(keyToSequence(press('Tab'), false), '\t');
  assert.equal(keyToSequence(press('Tab', { shiftKey: true }), false), SHIFT_TAB);
  assert.equal(keyToSequence(press('Backspace'), false), '\x7f');
});

test('keyToSequence leaves typing and modified editing keys to xterm', () => {
  assert.equal(keyToSequence(press('a'), false), undefined);
  assert.equal(keyToSequence(press('v', { ctrlKey: true }), false), undefined);
  assert.equal(keyToSequence(press('Backspace', { ctrlKey: true }), false), undefined);
  assert.equal(keyToSequence(press('Enter', { altKey: true }), false), undefined);
  assert.equal(keyToSequence(press('F10'), false), undefined);
});

test('capturesGamepadKey follows use_dpad and gamepad_ab_keys', () => {
  assert.equal(capturesGamepadKey('ArrowUp', false, true, false), true);
  assert.equal(capturesGamepadKey('ArrowUp', false, false, true), false);
  assert.equal(capturesGamepadKey('Escape', false, true, false), false);
  assert.equal(capturesGamepadKey('Enter', false, false, true), true);
  assert.equal(capturesGamepadKey('Escape', true, false, false), true);
});

test('KeyPressTracker sends a key arriving as keydown and controller event once', () => {
  const t = new KeyPressTracker();
  // controller event first, keydown within the tick: dropped
  let check = t.deferCheck('ArrowUp');
  t.down('ArrowUp');
  assert.equal(check(), false);
  // keydown first: dropped while held
  assert.equal(t.deferCheck('ArrowUp')(), false);
  t.up('ArrowUp');
  // controller event only: sent
  check = t.deferCheck('ArrowUp');
  assert.equal(check(), true);
});
