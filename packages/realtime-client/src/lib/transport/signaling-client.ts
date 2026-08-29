import type { ClientMessage } from '@zeroxsolutions/realtime';
import { parseServerFrame } from '../frames/parse-server-frame.js';

import type { SignalingHandlers } from './types.js';

/** A thin WebSocket adapter over the gateway signaling channel, the impure boundary the connection hook injects and tests mock; carries no secret. */
export class SignalingClient {
  private readonly socket: WebSocket;

  constructor(url: string, handlers: SignalingHandlers) {
    this.socket = new WebSocket(url);
    this.socket.addEventListener('open', () => handlers.onOpen?.());
    this.socket.addEventListener('message', (event: MessageEvent) => {
      const message = parseServerFrame(event.data);
      if (message !== null) {
        handlers.onMessage(message);
      }
    });
    this.socket.addEventListener('close', () => handlers.onClose?.());
    this.socket.addEventListener('error', () => handlers.onError?.());
  }

  /** Send a typed client message; silently no-ops until the socket is open. */
  send(message: ClientMessage): void {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  /** Close the channel - the connection hook calls this on leave / unmount / navigation. */
  close(): void {
    this.socket.close();
  }
}
