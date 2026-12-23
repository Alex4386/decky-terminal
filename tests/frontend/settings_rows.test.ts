import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS } from '../../src/common/config.ts';
import { ROWS, SETTINGS_GROUPS } from '../../src/common/settings_rows.ts';

// font_size shares the font row; the rest are edited on the Extra Keys page, or only read to build the first key profile
const NO_ROW = ['__version__', 'font_size', 'extra_keys', 'extra_keys_profiles', 'extra_keys_profile'];

test('every config key has exactly one settings row', () => {
  const keys = Object.keys(DEFAULT_CONFIG).filter((key) => !NO_ROW.includes(key));
  assert.deepEqual(ROWS.map((row) => row.key).sort(), keys.sort());
});

test('font family is a font row, handheld mode is in Input', () => {
  assert.equal(ROWS.find((row) => row.key === 'font_family')?.kind, 'font');
  assert.equal(ROWS.find((row) => row.key === 'handheld_mode')?.group, 'input');
  assert.equal(SETTINGS_GROUPS.some((group) => (group.id as string) === 'extra_keys'), false);
});

test('rows are in a known group, experimental rows in Experimental only', () => {
  const groups = SETTINGS_GROUPS.map((group) => group.id as string);
  for (const row of ROWS) {
    assert.ok(groups.includes(row.group), `${row.key} has unknown group ${row.group}`);
    assert.equal(row.group === 'experimental', EXPERIMENTAL_KEYS.includes(row.key), `group of ${row.key}`);
  }
});
