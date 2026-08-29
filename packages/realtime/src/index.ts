/** The signaling wire contract between a client and a room: the frames both sides exchange, and the shapes they carry. */
export {
  clientMessageSchema,
  negotiationContextSchema,
  serverMessageSchema,
  type ClientMessage,
  type NegotiationContext,
  type ServerMessage,
} from './lib/protocol/signaling.js';
export {
  localTrackSchema,
  participantSchema,
  remoteTrackSchema,
  subscribedTrackSchema,
  type LocalTrack,
  type Participant,
  type RemoteTrack,
  type SubscribedTrack,
} from './lib/protocol/participant.js';
