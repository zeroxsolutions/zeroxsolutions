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

/** A local track a client declares when it publishes: its peer-connection media id, name and kind. */
export const localTrackSchema = z.object({
  mid: z.string(),
  trackName: z.string(),
  kind: z.enum(['audio', 'video']),
});

/** A local track descriptor sent with a publish offer. */
export type LocalTrack = z.infer<typeof localTrackSchema>;
