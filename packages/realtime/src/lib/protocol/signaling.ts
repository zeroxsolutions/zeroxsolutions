import { z } from 'zod';
import {
  localTrackSchema,
  MAX_ADVERTISED_TRACKS,
  participantSchema,
  remoteTrackSchema,
  subscribedTrackSchema,
} from './participant.js';

/** Which SDP negotiation an answer resolves - a publish, a subscribe, or a renegotiate. */
export const negotiationContextSchema = z.enum(['publish', 'subscribe', 'renegotiate']);

/** Which negotiation an `answer` completes. */
export type NegotiationContext = z.infer<typeof negotiationContextSchema>;

/**
 * The ceiling on one session description. An SDP runs a few KB per m-section with a full codec list, so an
 * offer carrying the advertised-track cap sits well inside this - and the body is relayed to the SFU verbatim.
 */
export const MAX_SDP_LENGTH = 65536;

// --- Client -> server ---
// Every frame here is strict: an undeclared key is refused, not dropped. Stripping makes a client that
// speaks a wire this room does not indistinguishable from one that sent nothing extra.

/** Enter the room; the backend replies with a `welcome` (self + current roster). */
export const joinMessageSchema = z.strictObject({ type: z.literal('join') });

/** Publish local media: an SDP offer plus the local track descriptors the backend relays to the SFU. */
export const publishMessageSchema = z.strictObject({
  type: z.literal('publish'),
  sdp: z.string().max(MAX_SDP_LENGTH),
  tracks: z.array(localTrackSchema).max(MAX_ADVERTISED_TRACKS),
});

/** Subscribe to (pull) a remote participant's advertised track, by the session and name that reach the SFU. */
export const subscribeMessageSchema = z.strictObject({
  type: z.literal('subscribe'),
  track: subscribedTrackSchema,
});

/** Renegotiate the peer connection after adding or removing a local track. */
export const renegotiateMessageSchema = z.strictObject({
  type: z.literal('renegotiate'),
  sdp: z.string().max(MAX_SDP_LENGTH),
});

/** Leave the room; the backend removes the participant and notifies the others. */
export const leaveMessageSchema = z.strictObject({ type: z.literal('leave') });

/** Any message a client sends to the room over the signaling channel. */
export const clientMessageSchema = z.discriminatedUnion('type', [
  joinMessageSchema,
  publishMessageSchema,
  subscribeMessageSchema,
  renegotiateMessageSchema,
  leaveMessageSchema,
]);

/** A message from the browser to the room. */
export type ClientMessage = z.infer<typeof clientMessageSchema>;

// --- Server -> client ---

/** Acknowledge the join: the caller's own participant (with its `sfuSessionId`) plus the current roster. */
export const welcomeMessageSchema = z.object({
  type: z.literal('welcome'),
  self: participantSchema,
  roster: z.array(participantSchema),
});

/** The updated roster, published to every participant whenever presence changes. */
export const rosterMessageSchema = z.object({
  type: z.literal('roster'),
  roster: z.array(participantSchema),
});

/** A newly published remote track a participant may now subscribe to. */
export const trackAvailableMessageSchema = z.object({
  type: z.literal('track-available'),
  track: remoteTrackSchema,
});

/** The SFU's SDP answer for a pending publish / subscribe / renegotiate. */
export const answerMessageSchema = z.object({
  type: z.literal('answer'),
  context: negotiationContextSchema,
  sdp: z.string(),
});

/** A participant left the room. */
export const participantLeftMessageSchema = z.object({
  type: z.literal('participant-left'),
  userId: z.string(),
});

/** A recoverable error the backend reports over the channel (an unauthorized action, a bad message, ...). */
export const errorMessageSchema = z.object({
  type: z.literal('error'),
  code: z.string(),
  detail: z.string().optional(),
});

/** Any message the room sends to a client over the signaling channel. */
export const serverMessageSchema = z.discriminatedUnion('type', [
  welcomeMessageSchema,
  rosterMessageSchema,
  trackAvailableMessageSchema,
  answerMessageSchema,
  participantLeftMessageSchema,
  errorMessageSchema,
]);

/** A message from the room to the browser. */
export type ServerMessage = z.infer<typeof serverMessageSchema>;
