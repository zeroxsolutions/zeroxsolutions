import type { ServerMessage } from '@zeroxsolutions/realtime';

import { SignalingClient } from './signaling-client.js';

/**
 * The half of the WebSocket API the adapter uses, refusing what a real socket refuses: `send` on a socket
 * that is not open throws `InvalidStateError` in every browser, and the four readyState values are the
 * numbers the spec fixes, because the adapter compares against `WebSocket.OPEN` off the global.
 */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState: number = FakeWebSocket.CONNECTING;

  readonly sent: string[] = [];

  private readonly listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor(readonly url: string) {
    sockets.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('InvalidStateError: send() on a socket that is not OPEN');
    }
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit('close', {});
  }

  /** Complete the handshake, the way a server accepting the upgrade does. */
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit('open', {});
  }

  /** Deliver one inbound frame exactly as it arrived on the wire, text and all. */
  deliver(raw: string): void {
    this.emit('message', { data: raw });
  }

  fail(): void {
    this.emit('error', {});
  }

  private emit(type: string, event: unknown): void {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}

const sockets: FakeWebSocket[] = [];

const latest = (): FakeWebSocket => sockets[sockets.length - 1];

const roster: ServerMessage = { type: 'roster', roster: [] };

describe('SignalingClient', () => {
  beforeEach(() => {
    sockets.length = 0;
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens a socket at the url it is given', () => {
    new SignalingClient('wss://room/ws?token=t', { onMessage: vi.fn() });

    expect(sockets.map((socket) => socket.url)).toEqual(['wss://room/ws?token=t']);
  });

  it('sends a frame as JSON once the socket is open', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn() });
    latest().open();

    client.send({ type: 'join' });

    expect(latest().sent).toEqual(['{"type":"join"}']);
  });

  it('sends nothing while the socket is still connecting', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn() });

    // A real socket throws InvalidStateError here, and the hook sends on paths that can race the handshake.
    expect(() => client.send({ type: 'join' })).not.toThrow();
    expect(latest().sent).toEqual([]);
  });

  it('sends nothing after the socket has closed', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn() });
    latest().open();
    client.close();

    expect(() => client.send({ type: 'leave' })).not.toThrow();
    expect(latest().sent).toEqual([]);
  });

  it('closes the underlying socket', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn() });
    latest().open();

    client.close();

    expect(latest().readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('hands a valid frame to the caller as a parsed message', () => {
    const onMessage = vi.fn();
    new SignalingClient('wss://room/ws', { onMessage });

    latest().deliver(JSON.stringify(roster));

    expect(onMessage).toHaveBeenCalledWith(roster);
  });

  it('drops a frame the wire contract does not recognize', () => {
    const onMessage = vi.fn();
    new SignalingClient('wss://room/ws', { onMessage });

    latest().deliver('not json');
    latest().deliver(JSON.stringify({ type: 'raise-hand' }));
    latest().deliver(JSON.stringify({ type: 'roster' }));

    // Dropped, never handed on as null: the caller's handler is typed to a ServerMessage it can switch on.
    expect(onMessage).not.toHaveBeenCalled();
  });

  it('reports the lifecycle events the caller subscribed to', () => {
    const handlers = { onOpen: vi.fn(), onMessage: vi.fn(), onClose: vi.fn(), onError: vi.fn() };
    new SignalingClient('wss://room/ws', handlers);

    latest().open();
    latest().fail();
    latest().close();

    expect([
      handlers.onOpen.mock.calls.length,
      handlers.onError.mock.calls.length,
      handlers.onClose.mock.calls.length,
    ]).toEqual([1, 1, 1]);
  });

  it('needs no lifecycle handler at all', () => {
    new SignalingClient('wss://room/ws', { onMessage: vi.fn() });

    expect(() => {
      latest().open();
      latest().fail();
      latest().close();
    }).not.toThrow();
  });
});
