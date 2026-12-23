import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
// @ts-expect-error plain JS
import { MARKER, comment, compare } from '../../scripts/steam-compare.mjs';

const picture = (width: number, height: number, ...white: [number, number][]) => {
  const png = new PNG({ width, height });
  for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  for (const [x, y] of white) png.data.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4);
  return png;
};

test('steam-compare counts pixels that differ, also between sizes', () => {
  assert.equal(compare(picture(8, 8), picture(8, 8)).changed, 0);
  assert.equal(compare(picture(8, 8), picture(8, 8, [1, 1], [6, 6])).changed, 2);
  const { changed, diff } = compare(picture(8, 8), picture(8, 10));
  assert.ok(changed > 0);
  assert.deepEqual([diff.width, diff.height], [8, 10]);
});

test('steam-compare comment shows changed screens and folds the rest', () => {
  const text: string = comment([
    { name: 'panel', status: 'changed' }, { name: 'terminal', status: 'same' },
    { name: 'extra-keys', status: 'new', beforeError: 'no | <b>button</b>' }, { name: 'settings', status: 'failed' },
  ], 'https://x/pr-1/abc', 'abc');
  assert.ok(text.startsWith(MARKER));
  assert.match(text, /#### panel\n\n.*\n.*\n\| .*abc\/before\/panel\.png.*abc\/after\/panel\.png.*abc\/diff\/panel\.png/);
  assert.match(text, /could not be opened: no +b +button +\/b/);
  assert.match(text, /\*\*Could not be opened:\*\*\n- settings/);
  assert.match(text, /<details><summary>1 unchanged<\/summary>\n\nterminal<br>/);
  assert.match(comment([{ name: 'terminal', status: 'same' }], '.'), /No screen changed\./);
});
