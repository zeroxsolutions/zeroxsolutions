import type { ServerMessage } from '@zeroxsolutions/realtime';

/** The lifecycle + inbound-message callbacks the room connection subscribes to. */
export interface SignalingHandlers {
  onOpen?: () => void;
  onMessage: (message: ServerMessage) => void;
  onClose?: () => void;
  onError?: () => void;
}
