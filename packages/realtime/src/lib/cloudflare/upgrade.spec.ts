import { realtimeUpgrade } from './upgrade.js';

const namespace = (seen: string[]): DurableObjectNamespace =>
  ({
    idFromName: (name: string) => {
      seen.push(name);
      return { name };
    },
    // Node throws on a 101 Response - workerd accepts it, no node-environment spec can observe it.
    get: (): { fetch: () => Promise<Response> } => ({ fetch: async () => new Response(null, { status: 200 }) }),
  }) as never;

describe('realtimeUpgrade', () => {
  it('refuses a request that is not a WebSocket upgrade', async () => {
    const response = await realtimeUpgrade({ room: namespace([]) })(new Request('https://x/ws'), 'session:1');

    expect(response.status).toBe(426);
  });

  it('routes an upgrade to the object named by the key it is given', async () => {
    const seen: string[] = [];
    const request = new Request('https://x/ws', { headers: { upgrade: 'websocket' } });

    const response = await realtimeUpgrade({ room: namespace(seen) })(request, 'session:1');

    expect(response.status).toBe(200);
    expect(seen).toEqual(['session:1']);
  });
});
