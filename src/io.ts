import { call, addEventListener, removeEventListener } from "@decky/api";

export interface TerminalIO {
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
}

// Terminal I/O over Decky call() and events.
class DeckyEventIO implements TerminalIO {
  private disposed = false;
  private subscribed = false;
  private readonly event: string;
  private readonly listener: (data: string) => void;

  constructor(private readonly id: string, private readonly handlers: IOHandlers) {
    this.event = `terminal_output#${id}`;
    this.listener = (data) => handlers.onOutput(data);
  }

  async connect(): Promise<boolean> {
    if (this.disposed) return false;
    addEventListener<[string]>(this.event, this.listener);
    this.subscribed = true;
    await call<[terminal_id: string], void>("subscribe_terminal", this.id);
    // dispose's unsubscribe may have reached the backend first
    if (this.disposed) {
      call<[terminal_id: string], void>("unsubscribe_terminal", this.id).catch((e) => console.error('unsubscribe error', e));
      return false;
    }
    await call<[terminal_id: string], void>("send_terminal_buffer", this.id);
    return true;
  }

  input(data: string) {
    call<[terminal_id: string, input: string], boolean>("send_terminal_input", this.id, data)
      .then((ok) => { if (!ok && !this.disposed) this.handlers.onGone(); })
      .catch((e) => console.error('input failed', e));
  }

  binary(data: string) {
    call<[terminal_id: string, data: string], boolean>("send_terminal_binary", this.id, data)
      .catch((e) => console.error('binary input failed', e));
  }

  resize(rows: number, cols: number) {
    call<[terminal_id: string, rows: number, cols: number], boolean>("change_terminal_window_size", this.id, rows, cols)
      .catch((e) => console.error('resize failed', e));
  }

  dispose() {
    this.disposed = true;
    removeEventListener<[string]>(this.event, this.listener);
    if (this.subscribed) {
      call<[terminal_id: string], void>("unsubscribe_terminal", this.id).catch((e) => console.error('unsubscribe error', e));
    }
  }
}

export const openTerminalIO = (id: string, handlers: IOHandlers): TerminalIO => new DeckyEventIO(id, handlers);
