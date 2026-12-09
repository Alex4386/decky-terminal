import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS } from '../../src/common/config.ts';
import { ROWS, SETTINGS_GROUPS } from '../../src/common/settings_rows.ts';

test('every config key has exactly one settings row', () => {
  const keys = Object.keys(DEFAULT_CONFIG).filter((key) => key !== '__version__' && key !== 'custom_keys');
  assert.deepEqual(ROWS.map((row) => row.key).sort(), keys.sort());
});

test('rows are in a known group, experimental rows in Experimental only', () => {
  const groups = SETTINGS_GROUPS.map((group) => group.id as string);
  for (const row of ROWS) {
    assert.ok(groups.includes(row.group), `${row.key} has unknown group ${row.group}`);
    assert.equal(row.group === 'experimental', EXPERIMENTAL_KEYS.includes(row.key), `group of ${row.key}`);
  }
});
