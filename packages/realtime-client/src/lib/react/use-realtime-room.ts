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
  // The error standing right now, readable from a socket callback: those close over the render that made them.
  const errorRef = useRef<RoomConnectionError | null>(null);
  // The one writer of both, so the ref is exact for a close arriving in the same turn as the frame that set it.
  const reportError = useCallback((next: RoomConnectionError | null): void => {
    errorRef.current = next;
    setError(next);
  }, []);
  // The running attempt's abort handle, so `leave()` - an event handler outside the connect effect - cancels it without re-running the effect.
  const attemptRef = useRef<AbortController | null>(null);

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

  // Everything the view model holds about one connection, cleared together. Three sites reset a different
  // subset of it - which is how a deliberate `leave()` left `error: 'full'` standing for a UI to render as
  // "this room is full", and left the mute and camera toggles reading a room the user is no longer in.
  const clearRoom = useCallback((): void => {
    setState(initialRoomState);
    setLocalStream(null);
    setRemoteStreams(new Map());
    setIsMuted(false);
    setIsCameraOff(false);
    reportError(null);
  }, [reportError]);

  useEffect(() => {
    // This attempt's cancellation, and only this one's: the cleanup aborts it, so a run the next run
    // superseded stays cancelled and can never write the refs the surviving run now owns.
    const attempt = new AbortController();
    attemptRef.current = attempt;
    let socket: SignalingClient | null = null;
    let pc: RTCPeerConnection | null = null;
    let stream: MediaStream | null = null;

    /** Where every rejection from the void-fired negotiation helpers lands; an aborted attempt caused its own rejection by tearing the connection down, so it reports nothing. */
    const handleNegotiationFailure = (): void => {
      if (!attempt.signal.aborted) {
        reportError('generic');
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
      if (attempt.signal.aborted) {
        return;
      }
      await pc.setLocalDescription(offer);
      if (attempt.signal.aborted) {
        return;
      }
      socket.send({ type: 'publish', sdp: offer.sdp ?? '', tracks: describeLocalTracks(pc.getTransceivers()) });
      if (!attempt.signal.aborted) {
        setStatus('joined');
      }
    };

    const subscribe = async (track: RemoteTrack): Promise<void> => {
      pendingSubscriptionsRef.current.push(track);
      // The pair the pull reaches the SFU with, never the advertisement it answers: the owner and the kind
      // are the room's to determine, and it refuses a frame naming them.
      socket?.send({ type: 'subscribe', track: { sfuSessionId: track.sfuSessionId, trackName: track.trackName } });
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
          await pc.setRemoteDescription({ type: 'answer', sdp: message.sdp });
          return;
        case 'subscribe': {
          await pc.setRemoteDescription({ type: 'offer', sdp: message.sdp });
          if (attempt.signal.aborted) {
            return;
          }
          const answer = await pc.createAnswer();
          if (attempt.signal.aborted) {
            return;
          }
          await pc.setLocalDescription(answer);
          if (attempt.signal.aborted) {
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
      if (attempt.signal.aborted) {
        return;
      }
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
          // Surfaced, never terminal: the server half answers an error frame - `bad-message`, `media-failed` -
          // without closing the socket, so the room is still live and `status` stays where it is.
          reportError(message.code === 'room-full' ? 'full' : 'generic');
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
        const existing = next.get(owner.ownerUserId);
        // A new stream rather than addTrack on the stored one: the map value's identity is what a consumer
        // memoizes on, and mutating in place leaves it unchanged for every track after the first.
        next.set(
          owner.ownerUserId,
          new MediaStream(existing === undefined ? [event.track] : [...existing.getTracks(), event.track]),
        );
        return next;
      });
    };

    const connect = async (): Promise<void> => {
      setStatus('connecting');
      clearRoom();
      try {
        const url = await optionsRef.current.resolveUrl();
        if (attempt.signal.aborted) {
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        if (attempt.signal.aborted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);

        pc = new RTCPeerConnection();
        pc.addEventListener('track', handleTrack);
        pcRef.current = pc;

        socket = new SignalingClient(url, {
          onOpen: (): void => {
            socket?.send({ type: 'join' });
          },
          onMessage: handleMessage,
          onClose: (): void => {
            // A close under a standing error stays that error rather than becoming a plain exit.
            // `left` is what a deliberate leave() reports, so it would replace the reason a refused user never got in.
            if (!attempt.signal.aborted && errorRef.current === null) {
              setStatus('left');
            }
          },
          onError: (): void => {
            if (!attempt.signal.aborted) {
              reportError('generic');
              setStatus('error');
            }
          },
        });
        socketRef.current = socket;
      } catch (caught) {
        if (!attempt.signal.aborted) {
          reportError(isForbidden(caught) ? 'forbidden' : 'generic');
          setStatus('error');
        }
      }
    };
    void connect();

    return (): void => {
      attempt.abort();
      teardown();
    };
  }, [epoch, teardown, clearRoom, reportError]);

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
    // The same abort the effect's cleanup performs, without re-running the effect: a connect() still awaiting
    // resolveUrl or getUserMedia bails out instead of resuming past this teardown.
    attemptRef.current?.abort();
    socketRef.current?.send({ type: 'leave' });
    teardown();
    clearRoom();
    setStatus('left');
  };

  const rejoin = (): void => {
    clearRoom();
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
