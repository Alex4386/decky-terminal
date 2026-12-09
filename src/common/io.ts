// Terminal input/output. Decky logs every call() argument and every emitted
// event verbatim into Steam's log files, so by default I/O goes over a private
// WebSocket on 127.0.0.1 (py_modules/decky_terminal/io_server.py) whose secret
// travels as the WebSocket subprotocol, never in the URL.

export interface TerminalIO {
  // resolves false when this transport can't be used (caller falls back)
  connect(): Promise<boolean>;
  input(data: string): void;
  // xterm's onBinary: one char per byte (e.g. X10 mouse reports)
  binary(data: string): void;
  resize(rows: number, cols: number): void;
  dispose(): void;
}

export interface IOHandlers {
  onOutput: (data: string) => void;
  // the backend no longer knows this terminal (removed, or plugin restarted)
  onGone: () => void;
  // a dropped socket came back; the backend replays the screen, so clear it first
  onReconnect?: () => void;
}

export interface Endpoint {
  port: number;
  secret: string;
}

type Pending = ['i' | 'b', string];

export const CLOSE_NOT_FOUND = 4404;
const MAX_QUEUE = 1000;

export class TerminalSocket implements TerminalIO {
  private ws: WebSocket | null = null;
  private queue: Pending[] = [];
  private size: [number, number] | null = null;
  private disposed = false;
  private opened = false;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly id: string;
  private readonly getEndpoint: (refresh: boolean) => Promise<Endpoint | null>;
  private readonly handlers: IOHandlers;

  constructor(id: string, getEndpoint: (refresh: boolean) => Promise<Endpoint | null>, handlers: IOHandlers) {
    this.id = id;
    this.getEndpoint = getEndpoint;
    this.handlers = handlers;
  }

  // Resolves on the first open (true) or when the socket can't be opened at all (false).
  async connect(refresh = false): Promise<boolean> {
    const endpoint = this.disposed ? null : await this.getEndpoint(refresh);
    if (this.disposed) return false;
    if (!endpoint?.port || !endpoint.secret) {
      if (this.opened) this.scheduleReconnect();
      return false;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(`ws://127.0.0.1:${endpoint.port}/terminal/${encodeURIComponent(this.id)}`, [endpoint.secret]);
    } catch (e) {
      console.error('terminal socket failed', e);
      if (this.opened) this.scheduleReconnect();
      return false;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    return new Promise<boolean>((resolve) => {
      ws.onopen = () => {
        if (this.ws !== ws) return;
        if (this.opened) this.handlers.onReconnect?.();
        this.opened = true;
        this.retries = 0;
        if (this.size) ws.send(JSON.stringify({ r: this.size }));
        ws.send(JSON.stringify({ refresh: true }));
        for (const message of this.takePending()) this.sendNow(ws, message);
        resolve(true);
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') this.handlers.onOutput(ev.data);
      };
      ws.onclose = (ev) => {
        if (this.ws !== ws) return resolve(false);
        this.ws = null;
        if (this.disposed) return resolve(false);
        if (ev.code === CLOSE_NOT_FOUND) {
          this.handlers.onGone();
          return resolve(true);
        }
        // never opened: let the caller fall back instead of retrying forever
        if (!this.opened) return resolve(false);
        // connection lost or plugin restarted (new port and secret)
        this.scheduleReconnect();
      };
    });
  }

  private scheduleReconnect() {
    if (this.disposed || this.timer) return;
    const delay = Math.min(5000, 300 * 2 ** this.retries++);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect(true);
    }, delay);
  }

  private sendNow(ws: WebSocket, [kind, data]: Pending) {
    if (kind === 'i') ws.send(JSON.stringify({ i: data }));
    else ws.send(Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff));
  }

  private send(message: Pending) {
    if (this.ws?.readyState === WebSocket.OPEN) this.sendNow(this.ws, message);
    else if (this.queue.length < MAX_QUEUE) this.queue.push(message);
  }

  // input typed before the socket opened, handed to the fallback transport
  takePending(): Pending[] {
    const pending = this.queue;
    this.queue = [];
    return pending;
  }

  input(data: string) {
    this.send(['i', data]);
  }

  binary(data: string) {
    this.send(['b', data]);
  }

  resize(rows: number, cols: number) {
    this.size = [rows, cols];
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ r: this.size }));
  }

  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.ws?.close();
    this.ws = null;
    this.queue = [];
  }
}

// Uses the socket, or the fallback transport if the socket can't be opened,
// so a missing aiohttp or blocked port never leaves a dead terminal.
export class FallbackIO implements TerminalIO {
  private current: TerminalIO;
  private size: [number, number] | null = null;
  private disposed = false;
  private readonly socket: TerminalSocket;
  private readonly makeFallback: () => TerminalIO;

  constructor(socket: TerminalSocket, makeFallback: () => TerminalIO) {
    this.socket = socket;
    this.makeFallback = makeFallback;
    this.current = socket;
  }

  async connect(): Promise<boolean> {
    if (await this.socket.connect()) return true;
    if (this.disposed) return false;

    console.warn('terminal I/O socket unavailable, using Decky events');
    const pending = this.socket.takePending();
    this.socket.dispose();
    const fallback = this.makeFallback();
    this.current = fallback;
    if (this.size) fallback.resize(...this.size);
    for (const [kind, data] of pending) {
      if (kind === 'i') fallback.input(data);
      else fallback.binary(data);
    }
    return fallback.connect();
  }

  input(data: string) {
    this.current.input(data);
  }

  binary(data: string) {
    this.current.binary(data);
  }

  resize(rows: number, cols: number) {
    this.size = [rows, cols];
    this.current.resize(rows, cols);
  }

  dispose() {
    this.disposed = true;
    this.current.dispose();
  }
}
