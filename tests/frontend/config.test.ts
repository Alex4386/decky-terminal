import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, EXPERIMENTAL_KEYS, parseFontSize, withDefaults } from '../../src/common/config.ts';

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

test('parseFontSize accepts only positive integers', () => {
  assert.equal(parseFontSize('12'), 12);
  assert.equal(parseFontSize(16), 16);
  for (const v of ['', 'abc', '0', 0, -3, 1.5, NaN, null, undefined]) {
    assert.equal(parseFontSize(v), null);
  }
});

test('experimental keys default to off', () => {
  for (const key of EXPERIMENTAL_KEYS) assert.equal(DEFAULT_CONFIG[key], false);
});
