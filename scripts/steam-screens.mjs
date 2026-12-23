#!/usr/bin/env node
// Screenshots of a plugin build in real Steam (Game Mode, not signed in) with the released
// Decky Loader, in a container. With --base, the same screens of an older build too.
//
//   node scripts/steam-screens.mjs --head out/decky-terminal.zip [--base old.zip] [--out out/steam-screens]
//
// Writes <out>/after/*.png, <out>/before/*.png and <out>/screens.json. Fails if the --head
// build doesn't start or a screen of it can't be opened. Needs Docker and a CPU with AVX2 (Decky's).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const PLUGIN = 'Decky Terminal';
const TERMINAL = '00000000-0000-4000-8000-000000000000'; // named after its id, so always the same
const DEBUGGER = '127.0.0.1:9222';
const NAME = 'decky-terminal-steam';
const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

const { values: opts } = parseArgs({
  options: {
    head: { type: 'string' }, base: { type: 'string' }, out: { type: 'string', default: 'out/steam-screens' },
    loader: { type: 'string', default: 'latest' }, // a Decky Loader release tag
    keep: { type: 'boolean', default: false }, // leave the container running, and use it if it is
  },
});
if (!opts.head) throw new Error('--head <plugin.zip> is required');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
const inside = (script, ...args) => docker('exec', '-u', 'root', NAME, 'bash', '-ec', script, 'bash', ...args);

const until = async (what, seconds, check) => {
  const end = Date.now() + seconds * 1000;
  let last;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}${last ? `: ${last.message}` : ''}`);
    await sleep(500);
  }
};

// STEAM'S DEBUGGER =====================================

// The windows of Steam: SharedJSContext runs its JS and Decky's
const WINDOWS = { js: /^SharedJSContext$/, screen: /^Steam Big Picture Mode$/, panel: /^QuickAccess_/ };

const cdp = async (window, method, params = {}, seconds = 20) => {
  const targets = await (await fetch(`http://${DEBUGGER}/json`, { signal: AbortSignal.timeout(5000) })).json();
  const target = targets.find((t) => WINDOWS[window].test(t.title));
  if (!target) throw new Error(`no ${window} window`);
  const ws = new WebSocket(`ws://${DEBUGGER}/devtools/page/${target.id}`);
  try {
    return await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`${method} in ${window} timed out`)), seconds * 1000);
      ws.onerror = () => fail(new Error(`cannot open ${window}`));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
      ws.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.id !== 1) return;
        clearTimeout(timer);
        if (message.error) fail(new Error(message.error.message));
        else done(message.result);
      };
    });
  } finally {
    ws.close();
  }
};

// Run a function in a window of Steam; its arguments and result go through JSON
const run = async (window, fn, ...args) => {
  const { result, exceptionDetails } = await cdp(window, 'Runtime.evaluate', {
    expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

// A plugin that didn't start never answers
const call = (method, ...args) => run('js', (plugin, method, args) => Promise.race([
  window.DeckyBackend.call('loader/call_plugin_method', plugin, method, ...args),
  new Promise((_, fail) => setTimeout(() => fail(new Error(`${method}: the plugin's backend didn't answer`)), 10000)),
]), PLUGIN, method, args);

const navigate = (path) => run('js', (path) => {
  window.DFL.Navigation.Navigate(path);
  window.DFL.Navigation.CloseSideMenus();
}, path);

// Click what a person would: visible, by test id, accessible name or text
const click = (window, name) => until(`"${name}"`, 10, () => run(window, (name) => {
  // the last match is the innermost one: Steam's menu entries are plain divs
  const visible = [...document.body.querySelectorAll('*')].filter((e) => e.getClientRects().length > 0);
  const found = visible.filter((e) => e.dataset.testid === name || e.getAttribute('aria-label') === name || e.textContent.trim() === name);
  found.at(-1)?.click();
  return found.length > 0;
}, name));

const seen = (window, text) => until(`"${text}"`, 15, () => run(window, (text) => document.body.innerText.includes(text), text));

// SCREENS ==============================================

const openTerminal = async (config = {}) => {
  await call('append_config', { extra_keys: false, disable_virtual_keyboard: false, handheld_mode: false, ...config });
  await navigate('/library/home');
  await sleep(1000);
  await navigate(`/terminals/${TERMINAL}`);
  await seen('screen', 'notes.txt');
  await sleep(1000);
};
const openSettings = async (page) => {
  await navigate('/library/home');
  await sleep(1000);
  await navigate('/decky-terminal/settings');
  await seen('screen', 'Default Shell');
  if (page) await click('screen', page);
  await sleep(1000);
};
const scrollToEnd = () => run('screen', () => {
  for (const e of document.querySelectorAll('*')) if (e.scrollHeight > e.clientHeight + 100 && getComputedStyle(e).overflowY !== 'visible') e.scrollTop = e.scrollHeight;
});

const SCREENS = {
  panel: {
    window: 'panel',
    open: async () => {
      await run('js', () => window.DFL.Navigation.OpenQuickAccessMenu(window.DFL.QuickAccessTab.Decky));
      await seen('panel', PLUGIN);
      // left open it is still the previous build's: go back to Decky's list first
      await run('panel', () => {
        if (document.body.innerText.includes('Add Terminal')) document.querySelector('button').click();
      });
      await until('the plugin list', 10, () => run('panel', () => !document.body.innerText.includes('Add Terminal')));
      await click('panel', PLUGIN);
      await seen('panel', 'Add Terminal');
    },
  },
  terminal: { open: () => openTerminal() },
  'terminal-menu': { open: async () => { await openTerminal(); await click('screen', 'terminal-menu'); } },
  'terminal-extra-keys': { open: () => openTerminal({ extra_keys: true }) },
  'terminal-fullscreen': { open: async () => { await openTerminal(); await click('screen', 'terminal-fullscreen'); } },
  settings: { open: () => openSettings() },
  'settings-end': { open: async () => { await openSettings(); await scrollToEnd(); } },
  'extra-keys': { open: () => openSettings('Extra Keys') },
  'extra-keys-add': { open: async () => { await openSettings('Extra Keys'); await click('screen', 'Add Key'); } },
  'extra-keys-custom': { open: async () => { await openSettings('Extra Keys'); await click('screen', 'Add Key'); await click('screen', 'Custom Key'); } },
};

const photograph = async (window, file) => {
  await sleep(1200); // animations
  // what would differ from one picture to the next: a blinking cursor, process ids,
  // and Steam's top bar with the clock and whatever it is downloading
  await run(window, () => {
    const style = document.createElement('style');
    style.textContent = '.xterm-cursor { animation: none !important } * { caret-color: transparent !important }';
    document.head.append(style);
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let previous = '', node; (node = texts.nextNode()); previous = node.data) {
      if (previous === 'PID') node.data = '1234';
      if (!/^\d{1,2}:\d{2}( [AP]M)?$/.test(node.data)) continue;
      let bar = node.parentElement;
      while (bar.parentElement && bar.clientWidth < innerWidth) bar = bar.parentElement;
      if (bar.clientHeight < 100) for (const e of bar.children) e.style.visibility = 'hidden';
    }
  });
  await sleep(200);
  const { data } = await cdp(window, 'Page.captureScreenshot', { format: 'png' });
  const png = Buffer.from(data, 'base64');
  const { data: pixels } = PNG.sync.read(png);
  if (pixels.every((value, i) => value === pixels[i % 4])) throw new Error('the picture is blank');
  writeFileSync(file, png);
};

// A button of the controller, by Steam's number
const press = (button) => run('js', (button) => {
  window.FocusNavController.OnButtonDown(button, 1, 0);
  setTimeout(() => window.FocusNavController.OnButtonUp(button, 1, 0), 60);
}, button);

// B, as on a controller, until no dialog is left to cover the next screen
const closeDialogs = () => until('dialogs to close', 15, async () => {
  const open = () => run('screen', () => document.querySelectorAll('.ModalOverlayContent:not(.ModalOverlayBackground)').length);
  if (await open() === 0) return true;
  await press(2);
  await sleep(1000);
  return await open() === 0;
});

// Steam's screensaver starts after a few minutes without input, and then every picture is black
const wake = async () => {
  inside('export DISPLAY=:0; for x in 600 640 700; do xdotool mousemove $x 420; sleep .2; done; xdotool mousemove 1279 799');
  await sleep(300);
  // a stick click does nothing, but Steam only shows the focus and A/B hints after controller input
  await press(15);
  await sleep(300);
};

// STEAM AND DECKY ======================================

const unpack = (zip) => {
  docker('cp', resolve(zip), `${NAME}:/home/deck/plugin.zip`);
  inside(`rm -rf /home/deck/homebrew/plugins/* /home/deck/homebrew/settings/"$1" /home/deck/unpacked
    python3 -c 'import zipfile; zipfile.ZipFile("/home/deck/plugin.zip").extractall("/home/deck/unpacked")'
    mv /home/deck/unpacked/* /home/deck/homebrew/plugins/"$1"
    chown -R deck: /home/deck/homebrew`, PLUGIN);
};

const start = async () => {
  if (opts.keep && spawnSync('docker', ['exec', NAME, 'true']).status === 0) return;
  spawnSync('docker', ['rm', '-f', NAME]);
  let image = process.env.STEAM_IMAGE;
  if (!image) {
    image = NAME;
    log('building the container');
    docker('build', '--quiet', '--tag', image, `${ROOT}/tests/steam`);
  }
  log('starting Steam (downloads it first)');
  // Steam's web views and its runtime need user namespaces, which Docker's default profile blocks
  docker('run', '--detach', '--init', '--name', NAME, '--security-opt', 'seccomp=unconfined', '--security-opt', 'apparmor=unconfined',
    '--shm-size', '2g', '--publish', `${DEBUGGER}:9222`, ...(process.env.STEAM_DOCKER_ARGS?.split(' ') ?? []), image);
  await until('Steam', 600, () => run('screen', () => document.body.innerText.length > 0));

  const release = opts.loader === 'latest' ? 'latest/download' : `download/${opts.loader}`;
  log(`starting Decky Loader (${opts.loader})`);
  inside(`mkdir -p /home/deck/homebrew/{plugins,services,settings,logs,data} /home/deck/demo/{Games,Screenshots}
    touch /home/deck/demo/notes.txt; chown -R deck: /home/deck/homebrew /home/deck/demo
    test -e /home/deck/homebrew/services/PluginLoader || curl -sfL -o /home/deck/homebrew/services/PluginLoader "https://github.com/SteamDeckHomebrew/decky-loader/releases/$1/PluginLoader"
    chmod 755 /home/deck/homebrew/services/PluginLoader`, release);
  // Decky looks for plugins when it starts; install() replaces this one
  unpack(opts.base ?? opts.head);
  docker('exec', '-d', '-u', 'root', NAME, 'bash', '-c', `env -i PATH="$PATH" HOME=/root LIVE_RELOAD=0 LOG_LEVEL=INFO \
    UNPRIVILEGED_USER=deck UNPRIVILEGED_PATH=/home/deck/homebrew PRIVILEGED_PATH=/home/deck/homebrew PLUGIN_PATH=/home/deck/homebrew/plugins \
    ${process.env.LOADER_RUN ?? ''} /home/deck/homebrew/services/PluginLoader > /home/deck/loader.log 2>&1`);
  await until('Decky Loader', 180, () => run('js', () => Boolean(window.DeckyPluginLoader && window.DFL?.Navigation?.Navigate && window.DeckyBackend)));
  await sleep(3000);
};

const install = async (zip) => {
  await navigate('/library/home');
  unpack(zip);
  await run('js', (plugin) => window.DeckyBackend.call('loader/reload_plugin', plugin), PLUGIN);
  await sleep(4000);
  await run('js', (plugin) => window.DeckyPluginLoader.importPlugin(plugin, 'test', 1), PLUGIN);
  // a call made while the old backend stops is lost; one that never starts shows up in capture()
  await until('the backend', 40, () => call('get_config')).catch(() => {});
  await sleep(1000);
};

const reason = (e) => e.message.split('\n')[0].replace(/^Error: /, '');

const capture = async (dir, required) => {
  mkdirSync(dir, { recursive: true });
  const failed = {};
  let dead;
  await closeDialogs();
  try {
    await call('create_terminal', TERMINAL);
    await navigate(`/terminals/${TERMINAL}`);
    await sleep(2000);
    await call('send_terminal_input', TERMINAL, "cd ~/demo; clear; ls -1p; printf '\\033[1;32mgreen\\033[0m \\033[1;34mblue\\033[0m \\033[7m reversed \\033[0m\\n'\r");
    await sleep(1500);
  } catch (e) {
    if (required) throw e;
    dead = reason(e);
    log(`  ${dead}`);
  }
  for (const [name, { window = 'screen', open }] of Object.entries(SCREENS)) {
    // the panel is all there is to see of a plugin whose backend doesn't answer
    if (dead && window !== 'panel') {
      failed[name] = dead;
      continue;
    }
    try {
      await wake();
      await open();
      await photograph(window, `${dir}/${name}.png`);
      log(`  ${name}`);
    } catch (e) {
      failed[name] = reason(e);
      log(`  ${name}: ${failed[name]}`);
    }
    await run('js', () => window.DFL.Navigation.CloseSideMenus()).catch(() => {});
    await closeDialogs();
  }
  await call('remove_terminal', TERMINAL).catch(() => {});
  return failed;
};

rmSync(opts.out, { recursive: true, force: true });
let status = 0;
const result = { loader: opts.loader, screens: Object.keys(SCREENS), before: {}, after: {} };
try {
  await start();
  if (opts.base) {
    log('before');
    await install(opts.base);
    result.before = await capture(`${opts.out}/before`, false);
  }
  log('after');
  await install(opts.head);
  result.after = await capture(`${opts.out}/after`, true);
  if (Object.keys(result.after).length > 0) status = 1;
} catch (e) {
  console.error(e.message);
  status = 1;
} finally {
  mkdirSync(opts.out, { recursive: true });
  writeFileSync(`${opts.out}/screens.json`, JSON.stringify(result, null, 2));
  if (status) {
    spawnSync('docker', ['exec', NAME, 'bash', '-c', 'tail -n 30 /home/deck/loader.log /home/deck/homebrew/logs/*/*.log'], { stdio: 'inherit' });
  }
  if (!opts.keep) spawnSync('docker', ['rm', '-f', NAME]);
}
process.exit(status);
