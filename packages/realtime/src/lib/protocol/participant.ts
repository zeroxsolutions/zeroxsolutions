import { z } from 'zod';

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
 * The pair a pull reaches the SFU with: which session holds the track, and which track on it. A subscriber
 * echoes back the four-field advertisement, so the owner and the kind arrive and are dropped - the room
 * determines both, which is why neither is a slot a caller may fill.
 */
export const subscribedTrackSchema = z.object({
  sfuSessionId: z.string(),
  trackName: z.string(),
});

/** The track a subscribe names. */
export type SubscribedTrack = z.infer<typeof subscribedTrackSchema>;

/** A local track a client declares when it publishes: its peer-connection media id, name and kind. */
export const localTrackSchema = z.object({
  mid: z.string(),
  trackName: z.string(),
  kind: z.enum(['audio', 'video']),
});

/** A local track descriptor sent with a publish offer. */
export type LocalTrack = z.infer<typeof localTrackSchema>;
