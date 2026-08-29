'use client';

import type { RemoteTrack, ServerMessage } from '@zeroxsolutions/realtime';
import { useCallback, useEffect, useRef, useState } from 'react';

import { describeLocalTracks } from '../state/local-tracks.js';
import { initialRoomState, reduceRoomState } from '../state/room-state.js';
import type { RoomState } from '../state/types.js';
import { SignalingClient } from '../transport/signaling-client.js';

/** The connection lifecycle the room UI branches on, simplified for the client. */
export type RoomConnectionStatus = 'connecting' | 'joined' | 'error' | 'left';

/** A room-connect failure the UI maps to copy - a permission denial, the participant cap, or a generic fault. */
export type RoomConnectionError = 'forbidden' | 'full' | 'generic';

/** The view model the room UI renders - presence state plus the local + remote media and the participant controls. */
export interface RoomConnection {
  status: RoomConnectionStatus;
  error: RoomConnectionError | null;
  state: RoomState;
  localStream: MediaStream | null;
  remoteStreams: ReadonlyMap<string, MediaStream>;
  isMuted: boolean;
  isCameraOff: boolean;
  toggleMute: () => void;
  toggleCamera: () => void;
  leave: () => void;
  rejoin: () => void;
}

export interface UseRealtimeRoomOptions {
  /**
   * Resolve the presigned WebSocket URL. The product issues the ticket; this hook never calls an endpoint.
   * Pointing this at a different room does not reconnect the current session; call `rejoin()` for that.
   */
  readonly resolveUrl: () => Promise<string>;
  /**
   * Which advertised tracks to pull. `true` subscribes to every one, which makes egress N(N-1) in a room of
   * N - a cost the product owns, so a predicate narrows it.
   *
   * @defaultValue true
   */
  readonly autoSubscribe?: boolean | ((track: RemoteTrack) => boolean);
}

/** Whether a resolveUrl rejection carries a 403 - the only failure the caller sees mapped differently from a generic fault. */
function isForbidden(caught: unknown): boolean {
  return (
    typeof caught === 'object' &&
    caught !== null &&
    'status' in caught &&
    (caught as { status: unknown }).status === 403
  );
}

/** Drives the room's real-time connection, the one impure adapter to the browser's media/signaling systems; the mockable seam the room UI injects. */
export function useRealtimeRoom(options: UseRealtimeRoomOptions): RoomConnection {
  const [state, setState] = useState<RoomState>(initialRoomState);
  const [status, setStatus] = useState<RoomConnectionStatus>('connecting');
  const [error, setError] = useState<RoomConnectionError | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<ReadonlyMap<string, MediaStream>>(new Map());
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  // An epoch bumped by rejoin() so the connect effect re-runs after a deliberate leave, without unmounting.
  const [epoch, setEpoch] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<SignalingClient | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  // The remote tracks asked to pull, in order, correlated to the tracks that arrive on `pc.ontrack`.
  const pendingSubscriptionsRef = useRef<RemoteTrack[]>([]);
  // A latest ref so the connect effect (keyed only on the rejoin epoch) always reads the current options.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  // Hook-scoped so `leave()` - an event handler outside the connect effect - can cancel the in-flight
  // attempt too, not just unmount's cleanup: otherwise a connect() paused on resolveUrl/getUserMedia resumes
  // after leave() and re-populates the refs teardown() just cleared. Reset at the top of each effect run.
  const cancelledRef = useRef(false);

  // Close everything the connect effect opened; reads the refs rather than the effect's own locals because `leave()` is an event handler that must not re-run the effect.
  const teardown = useCallback((): void => {
    socketRef.current?.close();
    pcRef.current?.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    pendingSubscriptionsRef.current = [];
    socketRef.current = null;
    pcRef.current = null;
    localStreamRef.current = null;
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    let socket: SignalingClient | null = null;
    let pc: RTCPeerConnection | null = null;
    let stream: MediaStream | null = null;

    // publish/subscribe/applyAnswer are all fired with `void`, so a rejection from any of them - createOffer,
    // setLocalDescription, setRemoteDescription, createAnswer rejecting, or subscribe's own send throwing -
    // would otherwise be unhandled. Composes with cancelledRef rather than a second mechanism: a rejection
    // that only happened because leave()/unmount already tore this attempt down is our own doing, not a room
    // fault, so it is swallowed; any other rejection is a real negotiation failure. RoomConnectionError is a
    // published union with no member for "negotiation failed", so this maps to 'generic' - and status is left
    // alone, not set to 'error': the server half answers a failed negotiation with `{ type: 'error' }` and
    // keeps the room open, so the client half does too. A failed publish is not a dead room.
    const handleNegotiationFailure = (): void => {
      if (!cancelledRef.current) {
        setError('generic');
      }
    };

    const publish = async (): Promise<void> => {
      if (pc === null || stream === null || socket === null) {
        return;
      }
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
      const offer = await pc.createOffer();
      if (cancelledRef.current) {
        return;
      }
      await pc.setLocalDescription(offer);
      if (cancelledRef.current) {
        return;
      }
      socket.send({ type: 'publish', sdp: offer.sdp ?? '', tracks: describeLocalTracks(pc.getTransceivers()) });
      if (!cancelledRef.current) {
        setStatus('joined');
      }
    };

    const subscribe = async (track: RemoteTrack): Promise<void> => {
      pendingSubscriptionsRef.current.push(track);
      socket?.send({ type: 'subscribe', track });
    };

    // The SFU's SDP answer routes by the negotiation it completes, and the three contexts are three different
    // things on the wire: a publish answer completes our own offer, a subscribe answer is the SFU's OFFER we
    // must answer via `renegotiate`, and a renegotiate answer is only an acknowledgement.
    const applyAnswer = async (message: Extract<ServerMessage, { type: 'answer' }>): Promise<void> => {
      if (pc === null) {
        return;
      }
      switch (message.context) {
        case 'publish':
          // Nothing reads pc/socket again after this resolves - the function ends here, so there is no later
          // touch for cancellation to guard against, unlike the subscribe branch below.
          await pc.setRemoteDescription({ type: 'answer', sdp: message.sdp });
          return;
        case 'subscribe': {
          await pc.setRemoteDescription({ type: 'offer', sdp: message.sdp });
          if (cancelledRef.current) {
            return;
          }
          const answer = await pc.createAnswer();
          if (cancelledRef.current) {
            return;
          }
          await pc.setLocalDescription(answer);
          if (cancelledRef.current) {
            return;
          }
          socket?.send({ type: 'renegotiate', sdp: answer.sdp ?? '' });
          return;
        }
        case 'renegotiate':
          // An ack, not a description: the SFU returns no body for a renegotiate, so the room echoes back the
          // answer this client just sent. Setting it would apply an `answer` to a connection the subscribe
          // branch already returned to `stable`, which rejects with InvalidStateError.
          return;
      }
    };

    const handleMessage = (message: ServerMessage): void => {
      setState((prev) => reduceRoomState(prev, message));
      switch (message.type) {
        case 'welcome':
          void publish().catch(handleNegotiationFailure);
          break;
        case 'track-available': {
          const policy = optionsRef.current.autoSubscribe;
          const wanted =
            policy === undefined || policy === true || (typeof policy === 'function' && policy(message.track));
          if (wanted) {
            void subscribe(message.track).catch(handleNegotiationFailure);
          }
          break;
        }
        case 'answer':
          void applyAnswer(message).catch(handleNegotiationFailure);
          break;
        case 'participant-left':
          setRemoteStreams((prev) => {
            const next = new Map(prev);
            next.delete(message.userId);
            return next;
          });
          break;
        case 'error':
          // Surfaced, never terminal: `RoomConnectionStatus` has no member between 'joined' and 'error', and
          // 'error' is what a room UI branches on to render a dead room. The server half's guarantee is that
          // an error frame - `bad-message`, `media-failed` - is answered without a close, so the socket is
          // still open and still usable. Same posture as handleNegotiationFailure above.
          if (!cancelledRef.current) {
            setError(message.code === 'room-full' ? 'full' : 'generic');
          }
          break;
        default:
          break;
      }
    };

    // A pulled remote track arrives here and attaches to the owning participant's stream, FIFO-correlated to the subscribe requests.
    const handleTrack = (event: RTCTrackEvent): void => {
      const owner = pendingSubscriptionsRef.current.shift();
      if (owner === undefined) {
        return;
      }
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const existing = next.get(owner.ownerUserId) ?? new MediaStream();
        existing.addTrack(event.track);
        next.set(owner.ownerUserId, existing);
        return next;
      });
    };

    const connect = async (): Promise<void> => {
      setStatus('connecting');
      setError(null);
      try {
        const url = await optionsRef.current.resolveUrl();
        if (cancelledRef.current) {
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        if (cancelledRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsMuted(false);
        setIsCameraOff(false);

        pc = new RTCPeerConnection();
        pc.addEventListener('track', handleTrack);
        pcRef.current = pc;

        socket = new SignalingClient(url, {
          onOpen: (): void => socket?.send({ type: 'join' }),
          onMessage: handleMessage,
          onClose: (): void => {
            if (!cancelledRef.current) {
              setStatus('left');
            }
          },
          onError: (): void => {
            if (!cancelledRef.current) {
              setError('generic');
              setStatus('error');
            }
          },
        });
        socketRef.current = socket;
      } catch (caught) {
        if (!cancelledRef.current) {
          setError(isForbidden(caught) ? 'forbidden' : 'generic');
          setStatus('error');
        }
      }
    };
    void connect();

    return (): void => {
      cancelledRef.current = true;
      teardown();
    };
    // The effect is keyed only on the rejoin epoch, read through the stable `optionsRef`, so a re-render never reconnects on its own.
  }, [epoch, teardown]);

  const toggleMute = (): void => {
    const next = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setIsMuted(next);
  };

  const toggleCamera = (): void => {
    const next = !isCameraOff;
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
    setIsCameraOff(next);
  };

  const leave = (): void => {
    // Same cancellation the connect effect's own cleanup performs on unmount, so an in-flight connect()
    // (still awaiting resolveUrl or getUserMedia) bails out instead of resuming past this teardown.
    cancelledRef.current = true;
    socketRef.current?.send({ type: 'leave' });
    teardown();
    setLocalStream(null);
    setRemoteStreams(new Map());
    setStatus('left');
  };

  const rejoin = (): void => {
    setState(initialRoomState);
    setRemoteStreams(new Map());
    setLocalStream(null);
    setEpoch((value) => value + 1);
  };

  return {
    status,
    error,
    state,
    localStream,
    remoteStreams,
    isMuted,
    isCameraOff,
    toggleMute,
    toggleCamera,
    leave,
    rejoin,
  };
}
