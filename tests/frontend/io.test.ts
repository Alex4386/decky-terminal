import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FallbackIO, TerminalSocket } from '../../src/common/io.ts';
import type { TerminalIO } from '../../src/common/io.ts';

class FakeWebSocket {
  static OPEN = 1;
  static last: FakeWebSocket | null = null;
  readyState = 0;
  binaryType = '';
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  url: string;
  protocols: string[];
  constructor(url: string, protocols: string[]) {
    this.url = url;
    this.protocols = protocols;
    FakeWebSocket.last = this;
  }
  send(data: unknown) { this.sent.push(data); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  serverClose(code: number) { this.readyState = 3; this.onclose?.({ code }); }
}
(globalThis as any).WebSocket = FakeWebSocket;

const tick = () => new Promise((r) => setTimeout(r, 0));
const endpoint = async () => ({ port: 1234, secret: 'dt.s3cret' });
const handlers = () => {
  const h = { out: [] as string[], gone: 0, reconnects: 0 };
  return { h, handlers: { onOutput: (d: string) => h.out.push(d), onGone: () => h.gone++, onReconnect: () => h.reconnects++ } };
};

test('secret goes in the subprotocol; queued input, size and refresh are sent on open', async () => {
  const { h, handlers: hs } = handlers();
  const socket = new TerminalSocket('a b', endpoint, hs);
  socket.input('ls\r');
  socket.binary('\x1b[M \xff');
  socket.resize(24, 80);
  const connected = socket.connect();
  await tick();
  const ws = FakeWebSocket.last!;
  assert.equal(ws.url, 'ws://127.0.0.1:1234/terminal/a%20b');
  assert.deepEqual(ws.protocols, ['dt.s3cret']);
  ws.open();
  assert.equal(await connected, true);
  assert.deepEqual(ws.sent.slice(0, 3), ['{"r":[24,80]}', '{"refresh":true}', '{"i":"ls\\r"}']);
  assert.deepEqual([...(ws.sent[3] as Uint8Array)], [0x1b, 0x5b, 0x4d, 0x20, 0xff]);
  ws.onmessage?.({ data: 'hello' });
  assert.deepEqual(h.out, ['hello']);
  socket.dispose();
});

test('4404 reports the terminal as gone', async () => {
  const { h, handlers: hs } = handlers();
  const socket = new TerminalSocket('t', endpoint, hs);
  const connected = socket.connect();
  await tick();
  FakeWebSocket.last!.open();
  await connected;
  FakeWebSocket.last!.serverClose(4404);
  assert.equal(h.gone, 1);
  socket.dispose();
});

test('a socket that never opens resolves false; FallbackIO moves queued input to the fallback', async () => {
  const { handlers: hs } = handlers();
  const calls: string[] = [];
  const fallback: TerminalIO = {
    connect: async () => { calls.push('connect'); return true; },
    input: (d) => calls.push('input:' + d),
    binary: (d) => calls.push('binary:' + d),
    resize: (r, c) => calls.push(`resize:${r}x${c}`),
    dispose: () => calls.push('dispose'),
  };
  const io = new FallbackIO(new TerminalSocket('t', endpoint, hs), () => fallback);
  io.resize(30, 100);
  io.input('a');
  const connected = io.connect();
  await tick();
  FakeWebSocket.last!.serverClose(1006);
  assert.equal(await connected, true);
  io.input('b');
  assert.deepEqual(calls, ['resize:30x100', 'input:a', 'connect', 'input:b']);
});

test('no endpoint (backend without aiohttp) falls back immediately', async () => {
  const { handlers: hs } = handlers();
  let used = false;
  const fallback: TerminalIO = { connect: async () => (used = true), input() {}, binary() {}, resize() {}, dispose() {} };
  const io = new FallbackIO(new TerminalSocket('t', async () => null, hs), () => fallback);
  assert.equal(await io.connect(), true);
  assert.equal(used, true);
});

test('a dropped socket reconnects with a fresh endpoint and clears the screen before the replay', async () => {
  const { h, handlers: hs } = handlers();
  let fetches = 0;
  const socket = new TerminalSocket('t', async () => { fetches++; return { port: 1, secret: 's' }; }, hs);
  const connected = socket.connect();
  await tick();
  const first = FakeWebSocket.last!;
  first.open();
  await connected;
  first.serverClose(1006);
  await new Promise((r) => setTimeout(r, 350));
  const second = FakeWebSocket.last!;
  assert.notEqual(second, first);
  second.open();
  assert.equal(fetches, 2);
  assert.equal(h.reconnects, 1);
  assert.deepEqual(second.sent, ['{"refresh":true}']);
  socket.dispose();
});
