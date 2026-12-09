import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS } from '../../src/common/config.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('README configuration table documents every config key', () => {
  const readme = read('README.md');
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    const row = readme.split('\n').find((line) => line.startsWith(`| \`${key}\` |`));
    assert.ok(row, `README.md has no table row for ${key}`);
    const experimental = row.split(/(?<!\\)\|/)[4].trim(); // '\|' is a literal pipe inside a cell
    assert.equal(experimental, EXPERIMENTAL_KEYS.includes(key as keyof typeof DEFAULT_CONFIG) ? 'yes' : 'no', `experimental column for ${key}`);
  }
});

test('TESTING.md lists every experimental key', () => {
  const testing = read('docs/TESTING.md');
  for (const key of EXPERIMENTAL_KEYS) assert.ok(testing.includes(`\`${key}\``), `docs/TESTING.md does not mention ${key}`);
});
