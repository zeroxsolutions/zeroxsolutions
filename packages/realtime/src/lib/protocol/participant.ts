import { z } from 'zod';

/**
 * How many tracks one connection may have the room advertising at once - camera, microphone, a screen share
 * and its audio is four, and this is double that. It bounds a single publish frame and the table a sequence
 * of them builds, because a frame cannot carry more than the total it may reach.
 */
export const MAX_ADVERTISED_TRACKS = 8;

// The string bounds below are ceilings on what one frame may carry, not format checks: every one of these
// values is an id or a descriptor a browser or the SFU generates, orders of magnitude shorter than its cap.

/** One participant in a room roster, every field server-derived - the identity is the authenticated user id, never a client-declared one. */
export const participantSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  sfuSessionId: z.string(),
});

/** A room roster entry. */
export type Participant = z.infer<typeof participantSchema>;

/** A remote media track another participant published, that a client subscribes to by pulling its SFU track name. */
export const remoteTrackSchema = z.object({
  ownerUserId: z.string(),
  sfuSessionId: z.string(),
  trackName: z.string(),
  kind: z.enum(['audio', 'video']),
});

/** A pullable remote track advertised to the room. */
export type RemoteTrack = z.infer<typeof remoteTrackSchema>;

/**
 * The pair a pull reaches the SFU with: which session holds the track, and which track on it. The owner and
 * the kind of the advertisement a subscriber is answering are the room's to determine, so neither is a slot
 * a caller may fill - strict, so echoing the four-field advertisement back is refused rather than trimmed.
 */
export const subscribedTrackSchema = z.strictObject({
  sfuSessionId: z.string().max(128),
  trackName: z.string().max(128),
});

/** The track a subscribe names. */
export type SubscribedTrack = z.infer<typeof subscribedTrackSchema>;

/** A local track a client declares when it publishes: its peer-connection media id, name and kind. */
export const localTrackSchema = z.strictObject({
  // An SDP media id is a short token: browsers number them from "0", and Firefox's longest form is
  // "sdparta_<n>".
  mid: z.string().max(16),
  // A MediaStreamTrack id, which browsers generate as a UUID.
  trackName: z.string().max(128),
  kind: z.enum(['audio', 'video']),
});

/** A local track descriptor sent with a publish offer. */
export type LocalTrack = z.infer<typeof localTrackSchema>;
