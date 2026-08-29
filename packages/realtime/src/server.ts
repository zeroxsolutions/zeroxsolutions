/** The room session machine and the SFU port it talks through - the contract a server runtime wires a transport to. */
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
