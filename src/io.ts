import { call, addEventListener, removeEventListener } from "@decky/api";
import { Endpoint, FallbackIO, IOHandlers, TerminalIO, TerminalSocket } from "./common/io";
import { IoTransport } from "./common/config";

let endpointPromise: Promise<Endpoint | null> | null = null;

// cached; refreshed on reconnect because a plugin restart changes port and secret
const getEndpoint = (refresh: boolean) => {
  if (!endpointPromise || refresh) {
    endpointPromise = call<[], Endpoint | null>("get_io_endpoint").catch(() => null);
  }
  return endpointPromise;
};

// The original transport: Decky call() and events. Decky logs both verbatim.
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

export const openTerminalIO = (id: string, transport: IoTransport, handlers: IOHandlers): TerminalIO =>
  transport === 'decky'
    ? new DeckyEventIO(id, handlers)
    : new FallbackIO(new TerminalSocket(id, getEndpoint, handlers), () => new DeckyEventIO(id, handlers));
