/**
 * The room session machine, the SFU port it talks through and the caller-identity contract a participant is
 * admitted by - the contract a server runtime wires a transport to.
 */
export { createRealtime, type FrameResult, type Realtime, type RealtimeConfig } from './lib/session/machine.js';
export type { Dispatch, DispatchAudience, PresenceConnection } from './lib/presence/types.js';
export type {
  CloseTracksInput,
  IRealtimeProvider,
  PublishTracksInput,
  PublishTracksResult,
  RealtimeSession,
  RenegotiateInput,
  SubscribeTrackInput,
  SubscribeTrackResult,
} from './lib/provider/port.js';
export { isCallerId, MAX_USER_ID_LENGTH, RealtimeIdentityRejected } from './lib/protocol/identity.js';
