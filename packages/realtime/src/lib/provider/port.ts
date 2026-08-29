/** The port the room session machine calls to broker media through an SFU; a runtime supplies the implementation. */

/** A provisioned SFU session a client connects its peer connection to. */
export interface RealtimeSession {
  sessionId: string;
}

/** Publish local media: the publisher's SFU session, its SDP offer, and the local tracks it adds. */
export interface PublishTracksInput {
  readonly sessionId: string;
  readonly offerSdp: string;
  readonly tracks: readonly { readonly mid: string; readonly trackName: string }[];
}

/** The SFU's SDP answer to a publish offer plus the track names it assigned, relayed to the publisher. */
export interface PublishTracksResult {
  readonly answerSdp: string;
  readonly trackNames: readonly string[];
}

/** Subscribe to (pull) a remote track: the subscriber's SFU session, plus the owning session + track. */
export interface SubscribeTrackInput {
  readonly sessionId: string;
  readonly remoteSessionId: string;
  readonly trackName: string;
}

/** The SFU's response to a pull is an SDP OFFER the subscriber must answer: a pull makes the SFU the offerer. */
export interface SubscribeTrackResult {
  readonly offerSdp: string;
  readonly requiresImmediateRenegotiation: boolean;
}

/** Renegotiate a session: the SFU session and the client's SDP answer to a prior SFU offer. */
export interface RenegotiateInput {
  readonly sessionId: string;
  readonly answerSdp: string;
}

/** Close published tracks on a session (unpublish, or remove a track mid-session). */
export interface CloseTracksInput {
  readonly sessionId: string;
  readonly trackNames: readonly string[];
}

/** Server-side seam over the Cloudflare Realtime SFU control API. */
export interface IRealtimeProvider {
  /** The public Realtime app id (safe to hand to the browser). */
  readonly appId: string;
  /** Provision a new SFU session (`POST /apps/{appId}/sessions/new`). */
  createSession(): Promise<RealtimeSession>;
  /** Publish local tracks: relay the client's SDP offer to the SFU and return its answer plus the assigned track names. */
  publishTracks(input: PublishTracksInput): Promise<PublishTracksResult>;
  /** Subscribe to a remote track: the SFU answers with an OFFER the subscriber must accept and renegotiate. */
  subscribeTrack(input: SubscribeTrackInput): Promise<SubscribeTrackResult>;
  /** Relay the client's SDP answer to `PUT .../renegotiate`, completing a pull or a track change. */
  renegotiate(input: RenegotiateInput): Promise<void>;
  /** Close published tracks via `PUT .../tracks/close` (remove a track mid-session / unpublish). */
  closeTracks(input: CloseTracksInput): Promise<void>;
}
