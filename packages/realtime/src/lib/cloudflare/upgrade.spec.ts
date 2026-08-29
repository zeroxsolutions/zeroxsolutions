import { realtimeUpgrade } from './upgrade.js';

/** What the room object was reached with: the name it was addressed by, and the request it received. */
interface Routed {
  readonly key: string;
  readonly request: Request;
}

const namespace = (routed: Routed[]): DurableObjectNamespace =>
  ({
    idFromName: (name: string): { name: string } => ({ name }),
    // Node throws on a 101 Response - workerd accepts it, no node-environment spec can observe it.
    get: (id: { name: string }): { fetch: (request: Request) => Promise<Response> } => ({
      fetch: async (request: Request): Promise<Response> => {
        routed.push({ key: id.name, request });
        return new Response(null, { status: 200 });
      },
    }),
  }) as never;

const upgradeRequest = (headers: Record<string, string> = {}): Request =>
  new Request('https://x/ws', { headers: { upgrade: 'websocket', ...headers } });

describe('realtimeUpgrade', () => {
  it('refuses a request that is not a WebSocket upgrade', async () => {
    const response = await realtimeUpgrade({ room: namespace([]) })(new Request('https://x/ws'), {
      key: 'session:1',
      userId: 'alice',
    });

    expect(response.status).toBe(426);
  });

  it('routes an upgrade to the object named by the key it is given', async () => {
    const routed: Routed[] = [];

    const response = await realtimeUpgrade({ room: namespace(routed) })(upgradeRequest(), {
      key: 'session:1',
      userId: 'alice',
    });

    expect(response.status).toBe(200);
    expect(routed.map((entry) => entry.key)).toEqual(['session:1']);
  });

  it('stamps the caller the consumer resolved onto the request the room receives', async () => {
    const routed: Routed[] = [];

    await realtimeUpgrade({ room: namespace(routed) })(upgradeRequest(), { key: 'session:1', userId: 'alice' });

    expect(routed[0]?.request.headers.get('X-Room-User-Id')).toBe('alice');
  });

  it('replaces a client-supplied identity, so a forged one never reaches the room', async () => {
    const routed: Routed[] = [];

    await realtimeUpgrade({ room: namespace(routed) })(upgradeRequest({ 'X-Room-User-Id': 'victim' }), {
      key: 'session:1',
      userId: 'alice',
    });

    // `get` joins repeated values with a comma, so an inbound one surviving alongside the stamp shows here.
    expect(routed[0]?.request.headers.get('X-Room-User-Id')).toBe('alice');
  });

  it('leaves the upgrade header the room checks in place', async () => {
    const routed: Routed[] = [];

    await realtimeUpgrade({ room: namespace(routed) })(upgradeRequest(), { key: 'session:1', userId: 'alice' });

    expect(routed[0]?.request.headers.get('upgrade')).toBe('websocket');
  });
});
