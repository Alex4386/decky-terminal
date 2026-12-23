import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore: plain .mjs script without types
import { parseArgs, pickTargets } from '../../scripts/steam-screenshot.mjs';

test('steam-screenshot picks SharedJSContext and the Big Picture window', () => {
  const targets = [
    { id: '1', type: 'page', title: 'SharedJSContext' },
    { id: '2', type: 'page', title: 'QuickAccess_uid2' },
    { id: '3', type: 'page', title: 'Steam Big Picture Mode' },
    { id: '4', type: 'service_worker', title: 'Steam Big Picture Mode' },
  ];
  const { js, screen } = pickTargets(targets);
  assert.equal(js.id, '1');
  assert.equal(screen.id, '3');
  assert.equal(pickTargets([]).screen, undefined);
});

test('steam-screenshot arguments', () => {
  assert.deepEqual(parseArgs(['--host', 'deck', '--terminal', 'a b']), {
    host: 'deck', port: 8081, wait: 1500, name: 'terminal', route: '/terminals/a%20b', list: false,
  });
  assert.equal(parseArgs(['--settings']).route, '/decky-terminal/settings');
  assert.throws(() => parseArgs(['--name', '../x']));
  assert.throws(() => parseArgs(['--port']));
  assert.throws(() => parseArgs(['--bogus']));
});
