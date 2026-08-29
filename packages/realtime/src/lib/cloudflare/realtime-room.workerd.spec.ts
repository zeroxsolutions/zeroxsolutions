import { SELF } from 'cloudflare:test';
import type { HarnessStats } from '../../../test/room-worker.js';
import { MAX_ADVERTISED_TRACKS, type ServerMessage } from '../protocol/index.js';

/** One connected participant plus every frame the room has sent it, in arrival order. */
interface Peer {
  readonly socket: WebSocket;
  readonly received: ServerMessage[];
}

/** Open a socket to `room` as `user`, and start recording what the room sends back. */
async function connect(room: string, user: string): Promise<Peer> {
  const response = await SELF.fetch(`https://room.harness/?room=${room}&user=${user}`, {
    headers: { Upgrade: 'websocket' },
  });
  const socket = response.webSocket;
  if (!socket) {
    throw new Error(`the harness refused the upgrade for ${user}: ${response.status}`);
  }
  socket.accept();
  const received: ServerMessage[] = [];
  socket.addEventListener('message', (event: MessageEvent) => {
    received.push(JSON.parse(event.data as string) as ServerMessage);
  });
  return { socket, received };
}

/** Give the runtime room to deliver what is in flight, up to a bound - a hang is a failed assertion, never a hung suite. */
async function until(what: string, satisfied: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 400 && !satisfied(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  if (!satisfied()) {
    throw new Error(`timed out waiting for ${what}`);
  }
}

/** A socket in `room` that has completed its join, so media frames are open to it. */
const joined = async (room: string, user: string): Promise<Peer> => {
  const peer = await connect(room, user);
  peer.socket.send(JSON.stringify({ type: 'join' }));
  await until(`${user} to be welcomed`, () => peer.received.some((message) => message.type === 'welcome'));
  return peer;
};

/** A publish carrying a full complement of tracks - one frame at the cap, so a second one may not also be admitted. */
const publishFrame = (attempt: string): string =>
  JSON.stringify({
    type: 'publish',
    sdp: `v=0\r\noffer-${attempt}\r\n`,
    tracks: Array.from({ length: MAX_ADVERTISED_TRACKS }, (_, index) => ({
      mid: String(index),
      trackName: `track-${attempt}-${index}`,
      kind: 'video',
    })),
  });

/** How many media frames the room has resolved for this peer, answered or refused. */
const outcomes = (peer: Peer): number =>
  peer.received.filter((message) => message.type === 'answer' || message.type === 'error').length;

const statsOf = async (room: string): Promise<HarnessStats> =>
  (await SELF.fetch(`https://room.harness/stats?room=${room}`)).json<HarnessStats>();

describe('RealtimeRoom under workerd', () => {
  it('welcomes a socket that joins, so the harness reaches the real object', async () => {
    const alice = await joined('welcome-room', 'alice');

    expect(alice.received.map((message) => message.type)).toEqual(['welcome', 'roster']);
  });

  it('holds the advertised-track cap when one socket publishes concurrently', async () => {
    const alice = await joined('one-socket', 'alice');
    const bob = await joined('one-socket', 'bob');
    await until('both to be in the roster', () => alice.received.filter((m) => m.type === 'roster').length === 2);

    // Back-to-back, with no await between them. The handler reads the attachment, awaits the SFU and writes
    // the attachment back; a fetch is not a storage operation, so nothing closes the input gate across it.
    const attempts = 5;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      alice.socket.send(publishFrame(`x${attempt}`));
    }
    await until('every publish to be answered', () => outcomes(alice) === attempts);

    const counted = await statsOf('one-socket');
    const advertisedToBob = bob.received.filter((message) => message.type === 'track-available').length;

    // What reached the SFU is bounded by what one connection may have the room advertising.
    expect(counted.tracksPushed).toBeLessThanOrEqual(MAX_ADVERTISED_TRACKS);
    // So is what the room told the rest of the room about.
    expect(advertisedToBob).toBeLessThanOrEqual(MAX_ADVERTISED_TRACKS);
    // And every advertisement is one the room's own table will honour on a pull: advertised-then-refused is
    // the contradiction, and these two figures being equal is the absence of it.
    expect(advertisedToBob).toBe(Math.max(...counted.advertised));
  });

  it('runs one frame at a time per room, which is what the serialization costs', async () => {
    const alice = await joined('two-sockets', 'alice');
    const bob = await joined('two-sockets', 'bob');
    await until('both to be in the roster', () => alice.received.filter((m) => m.type === 'roster').length === 2);

    alice.socket.send(publishFrame('a'));
    bob.socket.send(publishFrame('b'));
    await until('both publishes to be answered', () => outcomes(alice) === 1 && outcomes(bob) === 1);

    const counted = await statsOf('two-sockets');

    // Both publishes land in full - the block orders them, it does not refuse either.
    expect(counted.tracksPushed).toBe(2 * MAX_ADVERTISED_TRACKS);
    // But they never overlap: the block is object-wide, so a second participant's frame waits behind the
    // first participant's SFU round trip. That is the throughput this fix spends.
    expect(counted.peakConcurrentCalls).toBe(1);
  });
});
