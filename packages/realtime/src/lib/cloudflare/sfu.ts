import type {
  CloseTracksInput,
  IRealtimeProvider,
  PublishTracksInput,
  PublishTracksResult,
  RealtimeSession,
  RenegotiateInput,
  SubscribeTrackInput,
  SubscribeTrackResult,
} from '../provider/index.js';

// The SFU data plane, for which Cloudflare ships no SDK by design - "No SDK provided (unopinionated).
// You manage sessions, tracks, and presence protocol"; RealtimeKit is the tier that has one.
const SFU_BASE = 'https://rtc.live.cloudflare.com/v1';

/** The SFU control API's session-description envelope (an SDP offer or answer). */
interface SfuSessionDescription {
  type: 'offer' | 'answer';
  sdp: string;
}

/** The SFU control API's `tracks/new` response (also returned, minus tracks, by close). */
interface SfuTracksResponse {
  sessionDescription?: SfuSessionDescription;
  requiresImmediateRenegotiation?: boolean;
  tracks?: { trackName?: string }[];
}

/** Raised when a call to the Cloudflare Realtime SFU control API fails, or answers with a shape the caller cannot use. */
export class RealtimeCallFailed extends Error {
  constructor(detail: string) {
    super(detail);
  }
}

/** Backs the realtime port with the Cloudflare Realtime SFU control API. */
export class CloudflareRealtimeProvider implements IRealtimeProvider {
  constructor(
    public readonly appId: string,
    private readonly appSecret: string,
  ) {}

  async createSession(): Promise<RealtimeSession> {
    const res = await this.sfuFetch('POST', 'sessions/new');
    const body = (await res.json()) as { sessionId: string };
    return { sessionId: body.sessionId };
  }

  async publishTracks(input: PublishTracksInput): Promise<PublishTracksResult> {
    const res = await this.sfuFetch('POST', `sessions/${input.sessionId}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp: input.offerSdp },
      tracks: input.tracks.map((track) => ({
        location: 'local',
        mid: track.mid,
        trackName: track.trackName,
      })),
    });
    const body = (await res.json()) as SfuTracksResponse;
    if (!body.sessionDescription) {
      throw new RealtimeCallFailed('Realtime publish returned no answer.');
    }
    return {
      answerSdp: body.sessionDescription.sdp,
      trackNames: (body.tracks ?? []).flatMap((track) => (track.trackName ? [track.trackName] : [])),
    };
  }

  async subscribeTrack(input: SubscribeTrackInput): Promise<SubscribeTrackResult> {
    const res = await this.sfuFetch('POST', `sessions/${input.sessionId}/tracks/new`, {
      tracks: [
        {
          location: 'remote',
          sessionId: input.remoteSessionId,
          trackName: input.trackName,
        },
      ],
    });
    const body = (await res.json()) as SfuTracksResponse;
    if (!body.sessionDescription) {
      throw new RealtimeCallFailed('Realtime subscribe returned no offer.');
    }
    return {
      offerSdp: body.sessionDescription.sdp,
      requiresImmediateRenegotiation: body.requiresImmediateRenegotiation ?? true,
    };
  }

  async renegotiate(input: RenegotiateInput): Promise<void> {
    await this.sfuFetch('PUT', `sessions/${input.sessionId}/renegotiate`, {
      sessionDescription: { type: 'answer', sdp: input.answerSdp },
    });
  }

  async closeTracks(input: CloseTracksInput): Promise<void> {
    await this.sfuFetch('PUT', `sessions/${input.sessionId}/tracks/close`, {
      tracks: input.trackNames.map((trackName) => ({ trackName })),
      force: false,
    });
  }

  /** One authenticated call to the SFU control API: the app secret rides the `Authorization` header only. */
  private async sfuFetch(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${SFU_BASE}/apps/${this.appId}/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.appSecret}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!res.ok) {
      throw new RealtimeCallFailed('Realtime SFU request failed.');
    }
    return res;
  }
}

/** Back the realtime port with the Cloudflare Realtime SFU control API. */
export function cloudflareRealtime(config: { appId: string; appSecret: string }): IRealtimeProvider {
  return new CloudflareRealtimeProvider(config.appId, config.appSecret);
}
