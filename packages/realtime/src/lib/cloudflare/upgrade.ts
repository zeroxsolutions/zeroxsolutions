/**
 * The routing hop: hand a raw upgrade to the room object named by `key`.
 *
 * The key is the caller's to derive - how a product addresses a room is its own business, and this
 * function never parses or validates it.
 */
export function realtimeUpgrade(config: {
  room: DurableObjectNamespace;
}): (request: Request, key: string) => Promise<Response> {
  return async (request: Request, key: string): Promise<Response> => {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    return config.room.get(config.room.idFromName(key)).fetch(request);
  };
}
