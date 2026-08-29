/**
 * The worker the workerd specs run against: a {@link RealtimeRoom} over an SFU stand-in that counts what it
 * was asked to do and how much of it overlapped, plus the two routes a spec drives it through - an upgrade,
 * and a read of what the room pushed and what it now advertises.
 *
 * It lives outside `src` because `tsconfig.lib.json` builds every `src/**` file that is not a spec, and this
 * is neither shipped nor a spec.
 */
import type { PresenceConnection } from '../src/lib/presence/index.js';
import type {
  CloseTracksInput,
  IRealtimeProvider,
  PublishTracksInput,
  PublishTracksResult,
  RealtimeSession,
  RenegotiateInput,
  SubscribeTrackInput,
  SubscribeTrackResult,
} from '../src/lib/provider/index.js';
import { RealtimeRoom } from '../src/lib/cloudflare/realtime-room.js';
import { realtimeUpgrade } from '../src/lib/cloudflare/upgrade.js';
import { createRealtime, type Realtime } from '../src/lib/session/index.js';

/** The bindings the harness worker deploys with - one namespace, holding a room per key a spec names. */
interface HarnessEnv {
  readonly ROOM: DurableObjectNamespace;
}

/** What one room recorded: what reached the SFU, how much of it overlapped, and what each socket now advertises. */
export interface HarnessStats {
  readonly publishCalls: number;
  readonly tracksPushed: number;
  /**
   * The most SFU calls this room ever had in flight at once. 1 means the runtime never delivered an event
   * while another handler was awaiting the SFU, which is the whole question a concurrency spec asks.
   */
  readonly peakConcurrentCalls: number;
  /** One entry per open socket: the size of that connection's advertised-track table. */
  readonly advertised: number[];
}

/**
 * The stand-in SFU's address. Nothing resolves it: the pool answers it from an `outboundService`, so the
 * call is a real `fetch()` on a real workerd I/O path and still reaches no network.
 */
const SFU_STUB = 'https://sfu.harness.invalid/tracks/new';

/** A room whose SFU is a counter, and which will answer for what it counted. */
export class HarnessRoom extends RealtimeRoom<HarnessEnv> {
  private publishCalls = 0;
  private tracksPushed = 0;
  private callsInFlight = 0;
  private peakConcurrentCalls = 0;
  private sessions = 0;

  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/stats') {
      return Response.json({
        publishCalls: this.publishCalls,
        tracksPushed: this.tracksPushed,
        peakConcurrentCalls: this.peakConcurrentCalls,
        advertised: this.ctx
          .getWebSockets()
          .map((socket) => (socket.deserializeAttachment() as PresenceConnection | null)?.publishedTracks.length ?? 0),
      } satisfies HarnessStats);
    }
    return super.fetch(request);
  }

  protected override realtime(): Realtime {
    return createRealtime({ provider: this.recordingSfu() });
  }

  /** One `fetch()` per call and nothing else - not a storage operation, so it leaves the input gate open. */
  private async callSfu(): Promise<void> {
    this.callsInFlight += 1;
    this.peakConcurrentCalls = Math.max(this.peakConcurrentCalls, this.callsInFlight);
    try {
      await fetch(SFU_STUB, { method: 'POST' });
    } finally {
      this.callsInFlight -= 1;
    }
  }

  private recordingSfu(): IRealtimeProvider {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the port is an object literal, so `this` inside its methods is the literal
    const room = this;
    return {
      appId: 'harness-app',
      async createSession(): Promise<RealtimeSession> {
        room.sessions += 1;
        return { sessionId: `sfu-session-${room.sessions}` };
      },
      async publishTracks(input: PublishTracksInput): Promise<PublishTracksResult> {
        room.publishCalls += 1;
        room.tracksPushed += input.tracks.length;
        await room.callSfu();
        return {
          answerSdp: 'v=0\r\nanswer\r\n',
          trackNames: input.tracks.map((track) => track.trackName),
        };
      },
      async subscribeTrack(_input: SubscribeTrackInput): Promise<SubscribeTrackResult> {
        await room.callSfu();
        return { offerSdp: 'v=0\r\noffer\r\n', requiresImmediateRenegotiation: true };
      },
      async renegotiate(_input: RenegotiateInput): Promise<void> {
        await room.callSfu();
      },
      async closeTracks(_input: CloseTracksInput): Promise<void> {
        await room.callSfu();
      },
    };
  }
}

/** Which room a request addresses - a spec names its own, so one spec's sockets are never another's. */
const roomKeyOf = (url: URL): string => url.searchParams.get('room') ?? 'harness';

export default {
  async fetch(request: Request, env: HarnessEnv): Promise<Response> {
    const url = new URL(request.url);
    const key = roomKeyOf(url);
    if (url.pathname === '/stats') {
      return env.ROOM.get(env.ROOM.idFromName(key)).fetch(request);
    }
    return realtimeUpgrade({ room: env.ROOM })(request, {
      key,
      userId: url.searchParams.get('user') ?? 'anonymous',
    });
  },
} satisfies ExportedHandler<HarnessEnv>;
