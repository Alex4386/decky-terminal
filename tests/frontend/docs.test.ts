import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS } from '../../src/common/config.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('README configuration table documents every config key', () => {
  const readme = read('README.md');
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    const row = readme.split('\n').find((line) => line.startsWith(`| \`${key}\` |`));
    assert.ok(row, `README.md has no table row for ${key}`);
    const cells = row.split(/(?<!\\)\|/).map((cell) => cell.trim()); // '\|' is a literal pipe inside a cell
    const value = DEFAULT_CONFIG[key as keyof typeof DEFAULT_CONFIG];
    assert.equal(cells[3], `\`${value === '' || typeof value !== 'string' ? JSON.stringify(value) : value}\``, `default column for ${key}`);
    const experimental = cells[4];
    assert.equal(experimental, EXPERIMENTAL_KEYS.includes(key as keyof typeof DEFAULT_CONFIG) ? 'yes' : 'no', `experimental column for ${key}`);
  }
});

test('TESTING.md lists every experimental key', () => {
  const testing = read('docs/TESTING.md');
  for (const key of EXPERIMENTAL_KEYS) assert.ok(testing.includes(`\`${key}\``), `docs/TESTING.md does not mention ${key}`);
});

test('SCREENSHOTS.md shows every UI baseline and links only existing images', () => {
  const gallery = read('docs/SCREENSHOTS.md');
  const linked = [...gallery.matchAll(/\]\(\.\.\/(tests\/ui\/__screenshots__\/[^)]+)\)/g)].map((m) => m[1]);
  const root = new URL('../../', import.meta.url);
  const baselines = readdirSync(new URL('tests/ui/__screenshots__/', root), { recursive: true })
    .map(String).filter((p) => p.endsWith('.png')).map((p) => `tests/ui/__screenshots__/${p}`);
  assert.ok(baselines.length > 0);
  for (const png of baselines) assert.ok(linked.includes(png), `docs/SCREENSHOTS.md does not show ${png}`);
  for (const link of linked) assert.ok(existsSync(new URL(link, root)), `docs/SCREENSHOTS.md links missing ${link}`);
});
