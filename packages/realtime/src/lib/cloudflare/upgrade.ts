import { stampCaller } from '../protocol/identity.js';

/** Which room an upgrade opens, and who the consumer's own authorization resolved the caller to be. */
export interface RealtimeUpgradeTarget {
  /** How a product addresses a room is its own business - the hop never parses or validates the key. */
  readonly key: string;
  /**
   * The caller the room admits as a participant; it accepts identity from nowhere else. 1 to 256 printable
   * ASCII characters (U+0021 to U+007E), no space, which is the contract {@link stampCaller} enforces - an id
   * outside it belongs to a product whose identities cannot be participant ids and need mapping to ones that
   * can.
   */
  readonly userId: string;
}

/**
 * The routing hop: stamp the resolved caller onto a raw upgrade and hand it to the room object named by `key`.
 *
 * @throws `RealtimeIdentityRejected` when `target.userId` is outside the set that field documents. Catch it
 * to answer the client, rather than letting it reach the runtime as an unhandled 500.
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
