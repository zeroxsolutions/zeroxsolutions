import { clientMessageSchema, type ClientMessage } from '@zeroxsolutions/realtime';
import { parseServerFrame } from '../frames/parse-server-frame.js';

import type { SendOutcome, SignalingHandlers } from './types.js';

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

  /**
   * Put one client message on the wire, and report what became of it.
   *
   * A frame the room would answer `bad-message` to never leaves: it is parsed against the same
   * `clientMessageSchema` the room parses it with, because TypeScript's excess-property check does not reach
   * a value passed by reference, so a whole `RemoteTrack` handed to a `subscribe` type-checks and is refused
   * on arrival. Refusing here is the only client-side signal a caller using the transport without the React
   * binding would otherwise get.
   */
  send(message: ClientMessage): SendOutcome {
    if (!clientMessageSchema.safeParse(message).success) {
      return 'invalid-frame';
    }
    if (this.socket.readyState !== WebSocket.OPEN) {
      return 'not-open';
    }
    this.socket.send(JSON.stringify(message));
    return 'sent';
  }

  /** Close the channel - the connection hook calls this on leave / unmount / navigation. */
  close(): void {
    this.socket.close();
  }
}
