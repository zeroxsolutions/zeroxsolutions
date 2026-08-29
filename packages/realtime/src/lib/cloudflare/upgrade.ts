import { stampCaller } from './identity.js';

/** Which room an upgrade opens, and who the consumer's own authorization resolved the caller to be. */
export interface RealtimeUpgradeTarget {
  /** How a product addresses a room is its own business - the hop never parses or validates the key. */
  readonly key: string;
  /** The caller the room admits as a participant; it accepts identity from nowhere else. */
  readonly userId: string;
}

/**
 * The routing hop: stamp the resolved caller onto a raw upgrade and hand it to the room object named by `key`.
 *
 * @example
 * ```ts
 * const upgrade = realtimeUpgrade({ room: env.ROOM });
 * const session = await authorize(request);
 * return upgrade(request, { key: `session:${session.roomId}`, userId: session.userId });
 * ```
 */
export function realtimeUpgrade(config: {
  room: DurableObjectNamespace;
}): (request: Request, target: RealtimeUpgradeTarget) => Promise<Response> {
  return async (request: Request, target: RealtimeUpgradeTarget): Promise<Response> => {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    return config.room.get(config.room.idFromName(target.key)).fetch(stampCaller(request, target.userId));
  };
}
