import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setShownTerminal, clearShownTerminal, isTerminalFocused } from '../../src/common/focus.ts';

test('only the shown terminal in a focused document counts as focused', () => {
  let focused = true;
  setShownTerminal('a', { hasFocus: () => focused });
  assert.equal(isTerminalFocused('a'), true);
  assert.equal(isTerminalFocused('b'), false);
  focused = false;
  assert.equal(isTerminalFocused('a'), false);
});

test('clearing a terminal that is no longer shown keeps the current one', () => {
  setShownTerminal('b', { hasFocus: () => true });
  clearShownTerminal('a');
  assert.equal(isTerminalFocused('b'), true);
  clearShownTerminal('b');
  assert.equal(isTerminalFocused('b'), false);
});
