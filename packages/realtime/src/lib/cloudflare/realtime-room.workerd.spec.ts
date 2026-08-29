import { SELF } from 'cloudflare:test';
import type { ServerMessage } from '../protocol/index.js';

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

describe('RealtimeRoom under workerd', () => {
  it('welcomes a socket that joins, so the harness reaches the real object', async () => {
    const alice = await joined('welcome-room', 'alice');

    expect(alice.received.map((message) => message.type)).toEqual(['welcome', 'roster']);
  });
});
