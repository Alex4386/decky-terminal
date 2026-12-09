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
    custom_keys: [{ label: 'q', send: ':q\\n' }, { label: 1 }, null],
    unknown_key: 1,
  });
  assert.equal(config.default_shell, '/bin/zsh');
  assert.equal(config.login_shell, false);
  assert.equal(config.use_dpad, false);
  assert.equal(config.extra_keys, true);
  assert.equal(config.font_family, '');
  assert.equal(config.font_size, 14);
  assert.deepEqual(config.custom_keys, [{ label: 'q', send: ':q\\n' }]);
  assert.equal('unknown_key' in config, false);
  assert.equal(config.open_terminal_on_create, true);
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

test('withDefaults validates io_transport against its allowed values', () => {
  assert.equal(withDefaults({ io_transport: 'decky' }).io_transport, 'decky');
  for (const io_transport of ['WebSocket', 'tcp', '', 1]) {
    assert.equal(withDefaults({ io_transport }).io_transport, 'websocket');
  }
});

test('withDefaults validates the extra keys position and layout', () => {
  assert.equal(withDefaults({ extra_keys_position: 'left' }).extra_keys_position, 'left');
  assert.equal(withDefaults({ extra_keys_layout: 'grid' }).extra_keys_layout, 'grid');
  for (const v of ['Left', 'top', '', 1, null]) {
    assert.equal(withDefaults({ extra_keys_position: v }).extra_keys_position, 'bottom');
    assert.equal(withDefaults({ extra_keys_layout: v }).extra_keys_layout, 'row');
  }
});

test('backend config.get defaults match DEFAULT_CONFIG', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../../py_modules/decky_terminal/__init__.py', import.meta.url), 'utf8');
  const python: Record<string, unknown> = { True: true, False: false, None: null };
  const reads = [...source.matchAll(/config(?:\(\)\))?\.get\("(\w+)"(?:, ([^)]+))?\)/g)];
  assert.ok(reads.length >= 6, 'expected the backend to read its settings with config.get');
  for (const [, key, raw] of reads) {
    assert.ok(key in DEFAULT_CONFIG, `backend reads unknown key ${key}`);
    // a missing default is None, read as "off" (`is True`) or "unset" (default_shell)
    const value = raw === undefined ? null : raw in python ? python[raw] : JSON.parse(raw);
    const expected = DEFAULT_CONFIG[key as keyof typeof DEFAULT_CONFIG];
    assert.ok(value === expected || (value === null && (expected === false || expected === '')), `backend default for ${key}: ${raw} vs ${JSON.stringify(expected)}`);
  }
});
