#!/usr/bin/env node
// Screenshot the real Steam UI on a device through CEF remote debugging (manual step, not CI).
// Needs Decky's "Allow Remote CEF Debugging" (port 8081) and Node 22+ (built-in fetch and WebSocket).
//
//   node scripts/steam-screenshot.mjs --host steamdeck.local --terminal <id>
//   node scripts/steam-screenshot.mjs --host steamdeck.local --settings
//   node scripts/steam-screenshot.mjs --host steamdeck.local --route /library/home --name library
//   node scripts/steam-screenshot.mjs --host steamdeck.local --list
//
// Writes out/steam-<name>.png. Navigation goes through Decky's DFL.Router in SharedJSContext
// (best effort: it needs Decky loaded and the plugin's routes registered).
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const parseArgs = (argv) => {
  const opts = { host: 'steamdeck.local', port: 8081, wait: 1500, name: undefined, route: undefined, list: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (argv[i + 1] === undefined) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '--host') opts.host = value();
    else if (arg === '--port') opts.port = Number(value());
    else if (arg === '--wait') opts.wait = Number(value());
    else if (arg === '--name') opts.name = value();
    else if (arg === '--route') opts.route = value();
    else if (arg === '--terminal') { const id = value(); opts.route = `/terminals/${encodeURIComponent(id)}`; opts.name ??= 'terminal'; }
    else if (arg === '--settings') { opts.route = '/decky-terminal/settings'; opts.name ??= 'settings'; }
    else if (arg === '--list') opts.list = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!Number.isInteger(opts.port) || !Number.isFinite(opts.wait)) throw new Error('--port and --wait take numbers');
  opts.name ??= 'screen';
  if (!/^[\w.-]+$/.test(opts.name)) throw new Error('--name may only use letters, digits, . _ -');
  return opts;
};

// SharedJSContext runs Steam's (and Decky's) JS; the Big Picture window is what is on screen.
export const pickTargets = (targets) => {
  const pages = targets.filter((t) => t.type === 'page');
  const js = pages.find((t) => t.title === 'SharedJSContext');
  const screen = pages.find((t) => /Big Picture/i.test(t.title))
    ?? pages.find((t) => t.title !== 'SharedJSContext' && /^Steam$/i.test(t.title));
  return { js, screen };
};

const connect = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url);
  let next = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(`${msg.error.message} (${msg.error.code})`));
    else waiter.resolve(msg.result);
  };
  ws.onerror = () => reject(new Error(`cannot open ${url}`));
  ws.onopen = () => resolve({
    send: (method, params = {}) => new Promise((res, rej) => {
      const id = ++next;
      pending.set(id, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id, method, params }));
    }),
    close: () => ws.close(),
  });
});

// webSocketDebuggerUrl may name localhost; always reach the device through --host
const socketUrl = (opts, target) => `ws://${opts.host}:${opts.port}/devtools/page/${target.id}`;

const main = async () => {
  const opts = parseArgs(process.argv.slice(2));
  const base = `http://${opts.host}:${opts.port}`;
  let targets;
  try {
    targets = await (await fetch(`${base}/json`)).json();
  } catch (e) {
    throw new Error(`no CEF debugger at ${base} (enable Decky > Developer > Allow Remote CEF Debugging): ${e.message}`);
  }
  if (opts.list) {
    for (const t of targets) console.log(`${t.type}\t${t.title}\t${t.url}`);
    return;
  }
  const { js, screen } = pickTargets(targets);
  if (!screen) throw new Error('no Big Picture target; is Steam in Game Mode? Use --list to see targets');

  if (opts.route) {
    if (!js) throw new Error('no SharedJSContext target; use --list to see targets');
    const cdp = await connect(socketUrl(opts, js));
    try {
      const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const router = window.DFL?.Router;
          if (!router?.Navigate) return 'no DFL.Router: is Decky Loader running?';
          router.CloseSideMenus?.();
          router.Navigate(${JSON.stringify(opts.route)});
          return 'ok';
        })()`,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(`navigation failed: ${exceptionDetails.text}`);
      if (result.value !== 'ok') throw new Error(result.value);
    } finally {
      cdp.close();
    }
    await new Promise((done) => setTimeout(done, opts.wait));
  }

  const cdp = await connect(socketUrl(opts, screen));
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    await mkdir('out', { recursive: true });
    const file = `out/steam-${opts.name}.png`;
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  } finally {
    cdp.close();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(`steam-screenshot: ${e.message}`);
    process.exit(1);
  });
}
