import { DurableObject } from 'cloudflare:workers';
import { callerOf } from '../protocol/identity.js';
import type { Realtime } from '../session/index.js';
import { isInRoom, type Dispatch, type PresenceConnection } from '../presence/index.js';
import { decodeFrame, type ServerMessage } from '../protocol/index.js';

/**
 * One instance per room key, holding the sockets of one room. Every decision is the machine's; this class
 * owns only what the Workers runtime owns - the pair, hibernation, and the per-socket attachment.
 *
 * It admits the caller the request's identity header names, and refuses 401 when no value there meets the
 * caller-id contract. That is presence, not provenance: nothing marks a request as having come through
 * `realtimeUpgrade`, so the object trusts its caller the way a private binding-only worker does. Keeping
 * that hop the only path to the namespace binding is the consumer's invariant - a worker that calls
 * `env.ROOM.get(id).fetch(request)` itself hands the client's own header to `admit`.
 *
 * @example
 * ```ts
 * export class SignalingRoom extends RealtimeRoom<AppBindings> {
 *   protected override realtime(env: AppBindings): Realtime {
 *     return createRealtime({ provider: cloudflareRealtime({ appId: env.APP_ID, appSecret: env.APP_SECRET }) });
 *   }
 * }
 * ```
 */
export abstract class RealtimeRoom<Bindings> extends DurableObject<Bindings> {
  /** The machine this room runs, built from the deploying worker's own bindings. */
  protected abstract realtime(env: Bindings): Realtime;

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const userId = callerOf(request);
    if (!userId) {
      // Identity is server-derived: reached other than through the hop, a request names no trustworthy caller.
      return new Response('Unauthorized', { status: 401 });
    }

    const participant = await this.realtime(this.env).admit(userId);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ participant, joined: false, publishedTracks: [] } satisfies PresenceConnection);
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * One frame, with every other event to this object held back while it runs. {@link applyFrame} reads the
   * attachment, awaits the SFU and writes the attachment back, and only a STORAGE operation closes the input
   * gate - a `fetch` does not, and `serializeAttachment` is not one either. Without the block, a second frame
   * on the same socket is delivered inside that window and reads a table the first has not written yet:
   * measured under workerd at five concurrent publishes pushing 40 tracks to the SFU past a cap of 8, with
   * the room's own table holding the 8 it will honour and the other 32 advertised to every peer.
   *
   * `blockConcurrencyWhile` resets the whole object when its callback rejects, so a failure is carried out of
   * the block as a value and thrown outside it - a frame that fails must still fail one socket, not the room.
   */
  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const failure = await this.ctx.blockConcurrencyWhile(async (): Promise<{ caught: unknown } | null> => {
      try {
        await this.applyFrame(ws, raw);
        return null;
      } catch (caught) {
        return { caught };
      }
    });
    if (failure) {
      throw failure.caught;
    }
  }

  private async applyFrame(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const connection = this.attachment(ws);
    if (!connection) {
      return;
    }
    const result = await this.realtime(this.env).onFrame(decodeFrame(raw), connection, this.connections(ws));
    if (result.connection) {
      ws.serializeAttachment(result.connection);
    }
    this.execute(ws, result.dispatches, result.close !== undefined);
    if (result.close) {
      ws.close(result.close.code, result.close.reason);
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.onDropped(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.onDropped(ws);
  }

  private onDropped(ws: WebSocket): void {
    const connection = this.attachment(ws);
    if (!connection) {
      return;
    }
    ws.serializeAttachment({ ...connection, joined: false } satisfies PresenceConnection);
    this.execute(ws, this.realtime(this.env).onDropped(connection, this.connections(ws)), true);
  }

  private attachment(ws: WebSocket): PresenceConnection | null {
    return (ws.deserializeAttachment() as PresenceConnection | null) ?? null;
  }

  /** The live connections rebuilt from the hibernatable sockets - the reason presence needs no storage. */
  private connections(exclude?: WebSocket): PresenceConnection[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => socket !== exclude)
      .map((socket) => this.attachment(socket))
      .filter((connection): connection is PresenceConnection => connection !== null);
  }

  private execute(origin: WebSocket, dispatches: readonly Dispatch[], excludeOrigin = false): void {
    for (const dispatch of dispatches) {
      switch (dispatch.audience) {
        case 'self':
          if (!excludeOrigin) {
            this.send(origin, dispatch.message);
          }
          break;
        case 'others':
          this.broadcast(dispatch.message, origin);
          break;
        case 'broadcast':
          this.broadcast(dispatch.message, excludeOrigin ? origin : undefined);
          break;
      }
    }
  }

  /** Send to the room's members, which is the set the roster names - a socket that has not joined is not in it. */
  private broadcast(message: ServerMessage, exclude?: WebSocket): void {
    const payload = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== exclude && isInRoom(this.attachment(socket))) {
        socket.send(payload);
      }
    }
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    socket.send(JSON.stringify(message));
  }
}
