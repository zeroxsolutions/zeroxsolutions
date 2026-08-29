import type { ServerMessage } from '@zeroxsolutions/realtime';

/**
 * What became of a frame handed to the transport. Never a throw and never a close: a refused frame leaves
 * the channel exactly as it found it, and the two refusals are distinct because they call for different
 * things - `not-open` is worth resending once the socket opens, `invalid-frame` never is.
 */
export type SendOutcome = 'sent' | 'not-open' | 'invalid-frame';

/** The lifecycle + inbound-message callbacks the room connection subscribes to. */
export interface SignalingHandlers {
  onOpen?: () => void;
  onMessage: (message: ServerMessage) => void;
  onClose?: () => void;
  onError?: () => void;
}
