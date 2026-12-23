#!/usr/bin/env node
// Compare the screenshots of scripts/steam-screens.mjs: <dir>/before with <dir>/after.
//
//   node scripts/steam-compare.mjs out/steam-screens [--images <url of the published dir>]
//
// Writes <dir>/diff/*.png for what changed and <dir>/comment.md, the pull request comment.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

// text rendering can differ by a few pixels from one start of Steam's renderer to the next
export const TOLERANCE = 20;

const enlarge = (png, width, height) => {
  if (png.width === width && png.height === height) return png;
  const out = new PNG({ width, height });
  PNG.bitblt(png, out, 0, 0, png.width, png.height, 0, 0);
  return out;
};

// {changed, diff}: how many pixels differ, and a picture of where
export const compare = (before, after) => {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(enlarge(before, width, height).data, enlarge(after, width, height).data, diff.data, width, height, { threshold: 0.1 });
  return { changed, diff };
};

export const MARKER = '<!-- steam-screenshots -->';
const image = (url, alt) => `<img src="${url}" alt="${alt}" width="400">`;

// screens: [{name, status: 'changed' | 'same' | 'new' | 'failed', error?, beforeError?}]
export const comment = (screens, images, commit = '') => {
  const lines = [MARKER, '### Screenshots in Steam', ''];
  const of = (status) => screens.filter((s) => s.status === status);
  const shown = [...of('changed'), ...of('new')];
  if (shown.length === 0) lines.push('No screen changed.', '');
  for (const { name, status, beforeError } of shown) {
    lines.push(`#### ${name}`, '', '| Before | After | Difference |', '|---|---|---|');
    const before = status === 'changed' ? image(`${images}/before/${name}.png`, 'before') : beforeError ? `could not be opened: ${beforeError.replace(/[|<>`\n]/g, ' ')}` : 'not taken';
    const diff = status === 'changed' ? image(`${images}/diff/${name}.png`, 'difference') : '';
    lines.push(`| ${before} | ${image(`${images}/after/${name}.png`, 'after')} | ${diff} |`, '');
  }
  if (of('failed').length > 0) lines.push('**Could not be opened:**', ...of('failed').map((s) => `- ${s.name}`), '');
  if (of('same').length > 0) {
    lines.push(`<details><summary>${of('same').length} unchanged</summary>`, '');
    for (const { name } of of('same')) lines.push(`${name}<br>${image(`${images}/after/${name}.png`, name)}`, '');
    lines.push('</details>', '');
  }
  if (commit) lines.push(`<sub>${commit}</sub>`, '');
  return lines.join('\n');
};

const main = () => {
  const { values, positionals: [dir] } = parseArgs({
    allowPositionals: true, options: { images: { type: 'string', default: '.' }, commit: { type: 'string', default: '' } },
  });
  if (!dir) throw new Error('usage: steam-compare.mjs <dir>');
  const taken = JSON.parse(readFileSync(`${dir}/screens.json`, 'utf8'));
  rmSync(`${dir}/diff`, { recursive: true, force: true });
  mkdirSync(`${dir}/diff`);
  const screens = taken.screens.map((name) => {
    const [before, after] = ['before', 'after'].map((side) => `${dir}/${side}/${name}.png`);
    if (!existsSync(after)) return { name, status: 'failed' };
    if (!existsSync(before)) return { name, status: 'new', beforeError: taken.before[name] };
    const { changed, diff } = compare(PNG.sync.read(readFileSync(before)), PNG.sync.read(readFileSync(after)));
    if (changed <= TOLERANCE) return { name, status: 'same', changed };
    writeFileSync(`${dir}/diff/${name}.png`, PNG.sync.write(diff));
    return { name, status: 'changed', changed };
  });
  for (const s of screens) console.log(s.name, s.status, s.changed ?? '');
  writeFileSync(`${dir}/comment.md`, comment(screens, values.images, values.commit));
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
