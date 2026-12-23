import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS, parsePositiveInt, withDefaults } from '../../src/common/config.ts';

test('withDefaults returns defaults for junk input', () => {
  for (const raw of [undefined, null, 'x', 42, [1, 2], {}]) {
    assert.deepEqual(withDefaults(raw), DEFAULT_CONFIG);
  }
});

test('withDefaults keeps valid values and drops wrong types', () => {
  const config = withDefaults({
    __version__: 1,
    default_shell: '/bin/zsh',
    login_shell: false,
    use_dpad: 'yes',
    extra_keys: true,
    font_family: 42,
    font_size: '14',
    extra_keys_profiles: [{ name: 'Vim', keys: ['esc'] }],
    extra_keys_profile: 1,
    unknown_key: 1,
  });
  assert.equal(config.default_shell, '/bin/zsh');
  assert.equal(config.login_shell, false);
  assert.equal(config.use_dpad, false);
  assert.equal(config.extra_keys, true);
  assert.equal(config.font_family, '');
  assert.equal(config.font_size, 14);
  assert.deepEqual(config.extra_keys_profiles, [{ name: 'Vim', keys: ['esc'] }]);
  assert.equal(config.extra_keys_profile, 1);
  assert.equal('unknown_key' in config, false);
  assert.equal(config.open_terminal_on_create, true);
});

test('withDefaults resets invalid profile fields', () => {
  for (const extra_keys_profiles of ['x', null, { name: 'a' }]) {
    assert.deepEqual(withDefaults({ extra_keys_profiles }).extra_keys_profiles, []);
  }
  for (const extra_keys_profile of [-1, 1.5, '2', null]) {
    assert.equal(withDefaults({ extra_keys_profile }).extra_keys_profile, 0);
  }
});

test('parsePositiveInt accepts only positive integers', () => {
  assert.equal(parsePositiveInt('12'), 12);
  assert.equal(parsePositiveInt(16), 16);
  for (const v of ['', 'abc', '0', 0, -3, 1.5, NaN, null, undefined]) {
    assert.equal(parsePositiveInt(v), null);
  }
});

test('experimental keys default to off', () => {
  for (const key of EXPERIMENTAL_KEYS) assert.equal(DEFAULT_CONFIG[key], false);
});

test('withDefaults falls back to the default scrollback for invalid values', () => {
  assert.equal(withDefaults({ scrollback: 1000 }).scrollback, 1000);
  for (const scrollback of [null, '', -5, 0, 'abc']) {
    assert.equal(withDefaults({ scrollback }).scrollback, DEFAULT_CONFIG.scrollback);
  }
  assert.equal(withDefaults({}).unicode11_widths, true);
  assert.equal(withDefaults({ unicode11_widths: false }).unicode11_widths, false);
});

test('withDefaults ignores keys it does not know', () => {
  assert.equal('io_transport' in withDefaults({ io_transport: 'websocket' }), false);
  assert.equal('extra_keys_layout' in withDefaults({ extra_keys_layout: 'grid' }), false);
  assert.equal('extra_keys_position' in withDefaults({ extra_keys_position: 'left' }), false);
});

test('backend config.get defaults match DEFAULT_CONFIG', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../../py_modules/decky_terminal/__init__.py', import.meta.url), 'utf8');
  const python: Record<string, unknown> = { True: true, False: false, None: null };
  const reads = [...source.matchAll(/config(?:\(\)\))?\.get\("(\w+)"(?:, ([^)]+))?\)/g)];
  assert.ok(reads.length >= 6, 'expected the backend to read its settings with config.get');
  // settings from before profiles, read only to build the Migrated profile
  const legacy = /LEGACY_EXTRA_KEYS_SETTINGS = \(([^)]*)\)/.exec(source)![1].match(/\w+/g)!;
  for (const [, key, raw] of reads) {
    if (legacy.includes(key)) continue;
    assert.ok(key in DEFAULT_CONFIG, `backend reads unknown key ${key}`);
    // a missing default is None, read as "off" (`is True`) or "unset" (default_shell)
    const value = raw === undefined ? null : raw in python ? python[raw] : JSON.parse(raw);
    const expected = DEFAULT_CONFIG[key as keyof typeof DEFAULT_CONFIG];
    assert.ok(value === expected || (value === null && (expected === false || expected === '')), `backend default for ${key}: ${raw} vs ${JSON.stringify(expected)}`);
  }
});

test('disable_ctrl_v_paste from an existing config turns the paste handler off until it is set', () => {
  assert.equal(withDefaults({}).alternate_paste_handler, true);
  assert.equal(withDefaults({ disable_ctrl_v_paste: false }).alternate_paste_handler, true);
  assert.equal(withDefaults({ disable_ctrl_v_paste: true }).alternate_paste_handler, false);
  assert.equal(withDefaults({ disable_ctrl_v_paste: true, alternate_paste_handler: true }).alternate_paste_handler, true);
});
