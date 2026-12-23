import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FONT_FAMILY, buildFontFamily } from '../../src/common/font.ts';

test('buildFontFamily quotes names and appends monospace (#9)', () => {
  assert.equal(buildFontFamily('FantasqueSansM Nerd Font'), '"FantasqueSansM Nerd Font", monospace');
  assert.equal(buildFontFamily(" 'Fira Code' , \"Hack\", monospace"), '"Fira Code", "Hack", monospace');
  assert.equal(buildFontFamily('a"b,,'), '"a\\"b", monospace');
  assert.equal(buildFontFamily(''), 'monospace');
});

test('default font family ends in monospace', () => {
  assert.equal(buildFontFamily(DEFAULT_FONT_FAMILY), '"Hack", "DejaVu Sans Mono", "Noto Sans Mono", monospace');
});
