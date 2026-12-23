import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FUNCTION_KEYS, KEYBOARD_ROWS, KeyPressTracker, SHIFT_TAB, activeProfile, applyModifiers, arrowKey, capturesGamepadKey, composeKeyId, decodeKeySequence,
  isFocusReport, isShiftEnter, isValidKeyId, keyIdFromEvent, keyLabel, keysOf, keyToSequence, sequenceData, sequenceLabel, DEFAULT_PROFILE, moveKey, nextProfileName, parseCustomKeys, readProfiles, resolveKey,
} from '../../src/common/keys.ts';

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

// EXTRA-KEYS PROFILES

const send = (data: string) => ({ kind: 'send', data });

test('resolveKey turns key ids into what the terminal gets', () => {
  assert.deepEqual(resolveKey('esc'), send('\x1b'));
  assert.deepEqual(resolveKey('tab'), send('\t'));
  assert.deepEqual(resolveKey('shift+tab'), send(SHIFT_TAB));
  assert.deepEqual(resolveKey('ctrl+c'), send('\x03'));
  assert.deepEqual(resolveKey('alt+x'), send('\x1bx'));
  assert.deepEqual(resolveKey('ctrl+alt+c'), send('\x1b\x03'));
  assert.deepEqual(resolveKey('ctrl+space'), send('\x00'));
  assert.deepEqual(resolveKey('alt+enter'), send('\x1b\r'));
  assert.deepEqual(resolveKey('f5'), send(FUNCTION_KEYS[4]));
  assert.deepEqual(resolveKey('ctrl+f5'), send('\x1b[15;5~'));
  assert.deepEqual(resolveKey('delete'), send('\x1b[3~'));
  assert.deepEqual(resolveKey('|'), send('|'));
  assert.deepEqual(resolveKey('+'), send('+'));
  assert.deepEqual(resolveKey('ctrl++'), send('+'));
  assert.deepEqual(resolveKey('up'), { kind: 'cursor', direction: 'A', ctrl: false, alt: false });
  assert.deepEqual(resolveKey('ctrl+alt+left'), { kind: 'cursor', direction: 'D', ctrl: true, alt: true });
  assert.deepEqual(resolveKey('end'), { kind: 'cursor', direction: 'F', ctrl: false, alt: false });
  assert.deepEqual(resolveKey('ctrl'), { kind: 'modifier', modifier: 'ctrl' });
  assert.deepEqual(resolveKey('alt'), { kind: 'modifier', modifier: 'alt' });
  assert.deepEqual(resolveKey('fn'), { kind: 'fn' });
  assert.deepEqual(resolveKey({ label: 'wq', send: ':wq\\n' }), send(':wq\n'));
});

test('keyLabel writes ^C and M-x', () => {
  assert.equal(keyLabel('esc'), 'Esc');
  assert.equal(keyLabel('ctrl+c'), '^C');
  assert.equal(keyLabel('alt+x'), 'M-x');
  assert.equal(keyLabel('ctrl+alt+c'), 'M-^C');
  assert.equal(keyLabel('shift+tab'), '⇧Tab');
  assert.equal(keyLabel('ctrl+f5'), '^F5');
  assert.equal(keyLabel('up'), '↑');
  assert.equal(keyLabel('ctrl+space'), '^Space');
  assert.equal(keyLabel('|'), '|');
  assert.equal(keyLabel('ctrl'), 'Ctrl');
  assert.equal(keyLabel('alt'), 'Alt');
  assert.equal(keyLabel('fn'), 'Fn');
  assert.equal(keyLabel({ label: 'wq', send: ':wq\\n' }), 'wq');
});

const ev = (key: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
  ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...mods });

test('keyIdFromEvent maps typed keys to key ids', () => {
  assert.equal(keyIdFromEvent(ev('a')), 'a');
  assert.equal(keyIdFromEvent(ev('A', { shiftKey: true })), 'A');
  assert.equal(keyIdFromEvent(ev('|', { shiftKey: true })), '|');
  assert.equal(keyIdFromEvent(ev('c', { ctrlKey: true })), 'ctrl+c');
  assert.equal(keyIdFromEvent(ev('C', { ctrlKey: true, shiftKey: true })), 'ctrl+c');
  assert.equal(keyIdFromEvent(ev('x', { altKey: true })), 'alt+x');
  assert.equal(keyIdFromEvent(ev('Tab', { shiftKey: true })), 'shift+tab');
  assert.equal(keyIdFromEvent(ev('ArrowUp', { ctrlKey: true })), 'ctrl+up');
  assert.equal(keyIdFromEvent(ev('F5', { altKey: true })), 'alt+f5');
  assert.equal(keyIdFromEvent(ev(' ')), 'space');
  assert.equal(keyIdFromEvent(ev('PageDown')), 'pgdn');
  for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'Unidentified', 'F13']) assert.equal(keyIdFromEvent(ev(key)), undefined);
  for (const key of ['a', 'Tab', 'ArrowLeft', 'F12', ' ']) assert.ok(isValidKeyId(keyIdFromEvent(ev(key, { ctrlKey: true }))!), key);
});

test('composeKeyId applies the picker modifiers', () => {
  const none = { shift: false, ctrl: false, alt: false };
  assert.equal(composeKeyId(['c', 'C'], none), 'c');
  assert.equal(composeKeyId(['c', 'C'], { ...none, shift: true }), 'C');
  assert.equal(composeKeyId(['c', 'C'], { ...none, ctrl: true }), 'ctrl+c');
  assert.equal(composeKeyId(['c', 'C'], { ...none, shift: true, ctrl: true }), 'ctrl+c');
  assert.equal(composeKeyId(['c', 'C'], { ...none, alt: true }), 'alt+c');
  assert.equal(composeKeyId(['1', '!'], { ...none, shift: true }), '!');
  assert.equal(composeKeyId(['tab', 'shift+tab'], { ...none, shift: true }), 'shift+tab');
  assert.equal(composeKeyId(['tab', 'shift+tab'], { ...none, shift: true, alt: true }), 'alt+shift+tab');
  assert.equal(composeKeyId(['esc'], { ...none, shift: true }), 'esc');
  assert.equal(composeKeyId(['f5'], { ...none, ctrl: true }), 'ctrl+f5');
  assert.equal(composeKeyId(['fn'], { shift: true, ctrl: true, alt: true }), 'fn');
});

test('every virtual keyboard key is a valid key id with any modifiers', () => {
  for (const row of KEYBOARD_ROWS) for (const key of row) {
    for (const shift of [false, true]) for (const ctrl of [false, true]) for (const alt of [false, true]) {
      const id = composeKeyId(key, { shift, ctrl, alt });
      assert.ok(isValidKeyId(id), id);
      assert.ok(keyLabel(id).length > 0, id);
    }
  }
});

test('isValidKeyId rejects unknown ids', () => {
  for (const id of ['esc', 'ctrl', 'alt', 'fn', 'ctrl+c', 'alt+shift+tab', 'f12', '+', 'alt++', '|']) assert.ok(isValidKeyId(id), id);
  for (const id of ['', 'ab', 'f13', 'f0', 'shift+a', 'ctrl+', 'ctrl+ab', 'ctrl++', 'super+c']) assert.equal(isValidKeyId(id), false, id);
});

test('readProfiles keeps valid profiles and keys, else gives the Default profile', () => {
  const vim = { name: 'Vim', keys: ['esc', ':', { label: 'wq', send: ':wq\\n' }] };
  assert.deepEqual(readProfiles({ extra_keys_profiles: [vim] }), [vim]);
  assert.deepEqual(
    readProfiles({ extra_keys_profiles: [{ name: 'A', keys: ['esc', 'bogus', 3, null, { label: 'x' }] }, { name: 1, keys: [] }, { name: 'B' }, null] }),
    [{ name: 'A', keys: ['esc'] }],
  );
  // an empty profile list, or one with only invalid profiles: the Default profile (the backend migrates old settings)
  for (const extra_keys_profiles of [undefined, [], 'x', [{ name: 2 }]]) {
    assert.deepEqual(readProfiles({ extra_keys_profiles, extra_keys_nano: true }), [DEFAULT_PROFILE]);
  }
  assert.deepEqual(DEFAULT_PROFILE, { name: 'Default', keys: ['esc', 'tab', 'ctrl', 'alt', 'left', 'up', 'down', 'right'] });
  // a copy: editing the fallback never changes the shared Default
  readProfiles({})[0].keys.push('fn');
  assert.equal(DEFAULT_PROFILE.keys.length, 8);
});

test('activeProfile picks the selected profile, else the first', () => {
  const profiles = [{ name: 'A', keys: ['esc'] }, { name: 'B', keys: ['tab'] }];
  assert.equal(activeProfile({ extra_keys_profiles: profiles, extra_keys_profile: 1 }).name, 'B');
  assert.equal(activeProfile({ extra_keys_profiles: profiles, extra_keys_profile: 5 }).name, 'A');
  assert.equal(activeProfile({ extra_keys_profiles: [], extra_keys_profile: 0 }).name, 'Default');
});

test('moveKey moves within bounds only', () => {
  const keys = ['a', 'b', 'c'];
  assert.deepEqual(moveKey(keys, 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveKey(keys, 2, 1), ['a', 'c', 'b']);
  assert.deepEqual(moveKey(keys, 0, 2), ['b', 'c', 'a']);
  assert.equal(moveKey(keys, 0, -1), keys);
  assert.equal(moveKey(keys, 2, 3), keys);
  assert.equal(moveKey(keys, 1, 1), keys);
  assert.deepEqual(keys, ['a', 'b', 'c']);
});

test('nextProfileName skips names in use', () => {
  assert.equal(nextProfileName([{ name: 'Default', keys: [] }]), 'Profile 2');
  assert.equal(nextProfileName([{ name: 'Default', keys: [] }, { name: 'Profile 3', keys: [] }]), 'Profile 4');
  assert.equal(nextProfileName([{ name: 'Profile 2', keys: [] }]), 'Profile 3');
  assert.equal(nextProfileName([]), 'Profile 1');
});

test('gamepad: X/Y are Backspace/Space, other buttons send nothing on their own', async () => {
  const { PAD, faceButtonSequence } = await import('../../src/common/keys.ts');
  assert.equal(faceButtonSequence(PAD.X), '\x7f');
  assert.equal(faceButtonSequence(PAD.Y), ' ');
  for (const b of [PAD.A, PAD.B, PAD.L1, PAD.R1, PAD.L2, PAD.R2, PAD.VIEW]) assert.equal(faceButtonSequence(b), undefined);
});

test('gamepad: View layer sends y/n, ^C, Home/End and Alt+arrows in both cursor modes', async () => {
  const { PAD, viewLayerSequence } = await import('../../src/common/keys.ts');
  assert.equal(viewLayerSequence(PAD.A, false), 'y');
  assert.equal(viewLayerSequence(PAD.B, false), 'n');
  assert.equal(viewLayerSequence(PAD.X, false), '\x03');
  assert.equal(viewLayerSequence(PAD.L1, false), '\x1b[H');
  assert.equal(viewLayerSequence(PAD.R1, true), '\x1bOF');
  assert.equal(viewLayerSequence(PAD.L2, false), '\x1b[1;3D');
  assert.equal(viewLayerSequence(PAD.R2, true), '\x1b[1;3C');
  assert.equal(viewLayerSequence(PAD.Y, false), undefined);
});

test('Ctrl is only kept where it changes what the key sends', async () => {
  const { composeKeyId, keyIdFromEvent, isValidKeyId } = await import('../../src/common/keys.ts');
  const mods = { shift: false, ctrl: true, alt: false };
  assert.equal(composeKeyId(['c', 'C'], mods), 'ctrl+c');
  assert.equal(composeKeyId(['1', '!'], mods), '1');
  assert.equal(composeKeyId(['enter'], mods), 'enter');
  assert.equal(composeKeyId(['up'], mods), 'ctrl+up');
  assert.equal(composeKeyId(['tab', 'shift+tab'], { ...mods, shift: true }), 'shift+tab');
  assert.equal(keyIdFromEvent({ key: '1', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }), '1');
  assert.equal(keyIdFromEvent({ key: 'Tab', ctrlKey: true, altKey: false, shiftKey: true, metaKey: false }), 'shift+tab');
  for (const id of ['ctrl+1', 'ctrl+!', 'ctrl+enter', 'ctrl+shift+tab']) assert.equal(isValidKeyId(id), false, id);
  for (const id of ['ctrl+c', 'ctrl+up', 'ctrl+f5', 'ctrl+space', 'alt+shift+tab']) assert.equal(isValidKeyId(id), true, id);
});

test('custom keys send their keys in order, cursor keys in the current mode', () => {
  assert.deepEqual(resolveKey({ label: 'wq', keys: ['esc', ':'] }), { kind: 'sequence', keys: ['esc', ':'] });
  assert.equal(sequenceData(['esc', ':', 'w', 'q', 'enter'], false), '\x1b:wq\r');
  assert.equal(sequenceData(['ctrl+x', 'ctrl+s'], false), '\x18\x13');
  assert.equal(sequenceData(['up', 'ctrl+left', 'f5'], true), '\x1bOA\x1b[1;5D\x1b[15~');
  assert.equal(sequenceLabel(['esc', ':', 'w', 'q', 'enter']), 'Esc :wq Enter');
  assert.equal(sequenceLabel(['ctrl+x', 'ctrl+s']), '^X ^S');
});

test('keysOf splits a sequence entered before profiles into keys sending the same bytes', () => {
  for (const send of [':q!\\r', '^B', '\\e[A ^?^@^_\\t\\n', '^\\\\^]^^', 'a^[b', 'é|']) {
    const keys = keysOf({ label: 'x', send });
    assert.ok(keys.every(isValidKeyId), send);
    assert.equal(sequenceData(keys, false), decodeKeySequence(send), send);
  }
  assert.deepEqual(keysOf('ctrl+c'), ['ctrl+c']);
  assert.deepEqual(keysOf('ctrl'), []);
});

test('readProfiles drops custom keys that send nothing', () => {
  const ok = { label: 'wq', keys: [':', 'w', 'q'] };
  const keys = [ok, { label: 'x', keys: [] }, { label: 'x', keys: ['ctrl'] }, { label: 'x', keys: ['nope'] }, { keys: ['a'] }, null];
  assert.deepEqual(readProfiles({ extra_keys_profiles: [{ name: 'P', keys }] }), [{ name: 'P', keys: [ok] }]);
});
