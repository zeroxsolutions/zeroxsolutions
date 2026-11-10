import type { ClientMessage, RemoteTrack, ServerMessage } from '@zeroxsolutions/realtime';

import { SignalingClient } from './signaling-client.js';
import type { SignalingHandlers } from './types.js';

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

/** One advertised track exactly as the room hands it over - four fields, of which a pull may name only two. */
const pulledTrack: RemoteTrack = {
  ownerUserId: 'someone-else',
  sfuSessionId: 'sfu-session',
  trackName: 'camera',
  kind: 'video',
};

describe('SignalingClient', () => {
  beforeEach(() => {
    sockets.length = 0;
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens a socket at the url it is given', () => {
    new SignalingClient('wss://room/ws?token=t', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });

    expect(sockets.map((socket) => socket.url)).toEqual(['wss://room/ws?token=t']);
  });

  it('sends a frame as JSON once the socket is open', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });
    latest().open();

    client.send({ type: 'join' });

    expect(latest().sent).toEqual(['{"type":"join"}']);
  });

  it('sends nothing while the socket is still connecting', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });

    // A real socket throws InvalidStateError here, and the hook sends on paths that can race the handshake.
    expect(() => client.send({ type: 'join' })).not.toThrow();
    expect(latest().sent).toEqual([]);
  });

  it('sends nothing after the socket has closed', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });
    latest().open();
    client.close();

    expect(() => client.send({ type: 'leave' })).not.toThrow();
    expect(latest().sent).toEqual([]);
  });

  it('keeps a frame the room would refuse off the wire, and says so', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });
    latest().open();

    // The advertisement a client is handed, echoed back whole. `subscribedTrackSchema` is strict and the
    // room determines the owner and the kind, so the room answers `bad-message` to this - and TypeScript's
    // excess-property check does not reach a variable passed by reference, which is how it gets sent at all.
    const echoed = { type: 'subscribe', track: pulledTrack } as unknown as ClientMessage;

    expect(client.send(echoed)).toBe('invalid-frame');
    expect(latest().sent).toEqual([]);
  });

  it('reports what it did with every frame it was handed', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });

    const beforeOpen = client.send({ type: 'join' });
    latest().open();
    const whileOpen = client.send({ type: 'join' });
    client.close();
    const afterClose = client.send({ type: 'leave' });

    // Three outcomes, all values: a caller learns that a frame never left, and whether resending it later
    // could work. Nothing throws and the channel is untouched either way.
    expect([beforeOpen, whileOpen, afterClose]).toEqual(['not-open', 'sent', 'not-open']);
  });

  it('closes the underlying socket', () => {
    const client = new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });
    latest().open();

    client.close();

    expect(latest().readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('hands a valid frame to the caller as a parsed message', () => {
    const onMessage = vi.fn<SignalingHandlers['onMessage']>();
    new SignalingClient('wss://room/ws', { onMessage });

    latest().deliver(JSON.stringify(roster));

    expect(onMessage).toHaveBeenCalledWith(roster);
  });

  it('drops a frame the wire contract does not recognize', () => {
    const onMessage = vi.fn<SignalingHandlers['onMessage']>();
    new SignalingClient('wss://room/ws', { onMessage });

    latest().deliver('not json');
    latest().deliver(JSON.stringify({ type: 'raise-hand' }));
    latest().deliver(JSON.stringify({ type: 'roster' }));

    // Dropped, never handed on as null: the caller's handler is typed to a ServerMessage it can switch on.
    expect(onMessage).not.toHaveBeenCalled();
  });

  it('reports the lifecycle events the caller subscribed to', () => {
    const handlers = {
      onOpen: vi.fn<NonNullable<SignalingHandlers['onOpen']>>(),
      onMessage: vi.fn<SignalingHandlers['onMessage']>(),
      onClose: vi.fn<NonNullable<SignalingHandlers['onClose']>>(),
      onError: vi.fn<NonNullable<SignalingHandlers['onError']>>(),
    };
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
    new SignalingClient('wss://room/ws', { onMessage: vi.fn<SignalingHandlers['onMessage']>() });

    expect(() => {
      latest().open();
      latest().fail();
      latest().close();
    }).not.toThrow();
  });
});
