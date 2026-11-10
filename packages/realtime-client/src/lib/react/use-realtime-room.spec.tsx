import { act, renderHook, waitFor } from '@testing-library/react';
import type { ClientMessage, Participant, RemoteTrack, ServerMessage } from '@zeroxsolutions/realtime';
import { StrictMode } from 'react';
import type { Mock } from 'vitest';

import { initialRoomState } from '../state/room-state.js';
import { useRealtimeRoom } from './use-realtime-room.js';

/**
 * The socket the real SignalingClient opens. jsdom supplies a WebSocket, but not the server on the other end
 * of one, so this stands in for the far side: a test completes the handshake and delivers the frames.
 * `send` refuses a socket that is not open the way every browser does, which keeps the adapter's readyState
 * guard load-bearing here as well as in its own spec. It judges nothing else: what reaches it is what the
 * adapter put on the wire.
 */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState: number = FakeWebSocket.CONNECTING;

  /** Every frame the hook put on the wire, decoded - the outbound half of its contract with the room. */
  readonly sentFrames: ClientMessage[] = [];

  private readonly listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor(readonly url: string) {
    sockets.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('InvalidStateError: send() on a socket that is not OPEN');
    }
    // Whatever arrives here is on the wire. `SignalingClient.send` is what parses an outbound frame against
    // `clientMessageSchema` now, so a frame the room would refuse is absent from this list rather than
    // rejected by it - and every assertion below is on what this list holds.
    this.sentFrames.push(JSON.parse(data) as ClientMessage);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit('close', {});
  }

  /** Complete the handshake, the way a server accepting the upgrade does. Idempotent, so a test may re-await. */
  open(): void {
    if (this.readyState === FakeWebSocket.OPEN) {
      return;
    }
    this.readyState = FakeWebSocket.OPEN;
    this.emit('open', {});
  }

  /** Deliver one frame from the room, over the wire it really arrives on, so the adapter parses it. */
  deliver(message: ServerMessage): void {
    this.emit('message', { data: JSON.stringify(message) });
  }

  private emit(type: string, event: unknown): void {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}

/** Every socket the hook opened, newest last - the hook keeps its SignalingClient to itself. */
const sockets: FakeWebSocket[] = [];

/** A local media track with the two members the hook touches - the enabled flag it toggles and the stop it calls on teardown. */
function fakeTrack(kind: 'audio' | 'video'): MediaStreamTrack {
  return {
    kind,
    id: `${kind}-track`,
    enabled: true,
    stop: vi.fn<MediaStreamTrack['stop']>(),
  } as unknown as MediaStreamTrack;
}

/** The MediaStream half of the media API: the kind-filtered accessors the mute/camera toggles read, over a track list. */
class FakeMediaStream {
  private readonly tracks: MediaStreamTrack[];

  constructor(tracks: readonly MediaStreamTrack[] = []) {
    this.tracks = [...tracks];
  }

  getTracks(): MediaStreamTrack[] {
    return [...this.tracks];
  }

  getAudioTracks(): MediaStreamTrack[] {
    return this.tracks.filter((track) => track.kind === 'audio');
  }

  getVideoTracks(): MediaStreamTrack[] {
    return this.tracks.filter((track) => track.kind === 'video');
  }
}

/** What `getUserMedia` hands back - one track of each kind, so the two toggles are distinguishable. */
function fakeMediaStream(): MediaStream {
  return new FakeMediaStream([fakeTrack('audio'), fakeTrack('video')]) as unknown as MediaStream;
}

// jsdom has no RTCPeerConnection at all, so this stands in for the whole of it.
// The negotiation methods are regular prototype methods, not fields, so a test can vi.spyOn one of them.
// `signalingState` is modelled rather than resolving every description, because which negotiation an
// `answer` frame completes is only observable through the state machine: WebRTC 1.0's
// setRemoteDescription steps reject an `answer` offered in `stable` with InvalidStateError. Its close()
// steps set the state to `closed`, after which every setLocal/setRemoteDescription, createOffer and
// createAnswer rejects too, which is what makes a teardown that never closed the connection visible.
class FakeRTCPeerConnection {
  signalingState: RTCSignalingState = 'stable';

  private trackListener: ((event: RTCTrackEvent) => void) | null = null;

  private readonly transceivers: { mid: string | null; sender: { track: MediaStreamTrack } }[] = [];

  constructor() {
    peerConnections.push(this);
  }

  addEventListener = (type: string, listener: (event: RTCTrackEvent) => void): void => {
    if (type === 'track') {
      this.trackListener = listener;
    }
  };

  addTrack = (track: MediaStreamTrack): void => {
    this.transceivers.push({ mid: null, sender: { track } });
  };

  /** Deliver a pulled remote track, the way the browser fires `track` once a subscribe is answered. */
  emitTrack(track: MediaStreamTrack): void {
    this.trackListener?.({ track } as RTCTrackEvent);
  }

  close = (): void => {
    this.signalingState = 'closed';
  };

  getTransceivers(): RTCRtpTransceiver[] {
    return this.transceivers as unknown as RTCRtpTransceiver[];
  }

  createOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.signalingState === 'closed') {
      return Promise.reject(this.invalidState('createOffer', 'offer'));
    }
    return Promise.resolve({ type: 'offer', sdp: 'offer-sdp' });
  }

  setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    if (description.type === 'offer' && this.signalingState === 'stable') {
      this.signalingState = 'have-local-offer';
      // A transceiver has no `mid` until an offer is applied locally - WebRTC 1.0 assigns them as part of
      // setLocalDescription, and describeLocalTracks skips every transceiver still missing one.
      this.transceivers.forEach((transceiver, index) => {
        transceiver.mid ??= String(index);
      });
      return Promise.resolve();
    }
    if (description.type === 'answer' && this.signalingState === 'have-remote-offer') {
      this.signalingState = 'stable';
      return Promise.resolve();
    }
    return Promise.reject(this.invalidState('setLocalDescription', description.type));
  }

  setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    if (description.type === 'offer' && this.signalingState === 'stable') {
      this.signalingState = 'have-remote-offer';
      return Promise.resolve();
    }
    if (description.type === 'answer' && this.signalingState === 'have-local-offer') {
      this.signalingState = 'stable';
      return Promise.resolve();
    }
    return Promise.reject(this.invalidState('setRemoteDescription', description.type));
  }

  createAnswer(): Promise<RTCSessionDescriptionInit> {
    if (this.signalingState === 'closed') {
      return Promise.reject(this.invalidState('createAnswer', 'answer'));
    }
    return Promise.resolve({ type: 'answer', sdp: 'answer-sdp' });
  }

  private invalidState(method: string, type: string | undefined): Error {
    return new Error(`InvalidStateError: ${method}(${String(type)}) in ${this.signalingState}`);
  }
}

// Every connection the hook opens, newest last: the hook keeps its RTCPeerConnection to itself, so this is
// how a test reaches the one it is driving.
const peerConnections: FakeRTCPeerConnection[] = [];

const latestPeerConnection = (): FakeRTCPeerConnection => peerConnections[peerConnections.length - 1];

const resolveImmediately = async (): Promise<string> => 'wss://room/ws';

const videoTrack: RemoteTrack = { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'cam', kind: 'video' };
const audioTrack: RemoteTrack = { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'mic', kind: 'audio' };

/** The subscribe frame an advertised track produces - the pair that reaches the SFU, and nothing the room already knows. */
const pullOf = (track: RemoteTrack): ClientMessage => ({
  type: 'subscribe',
  track: { sfuSessionId: track.sfuSessionId, trackName: track.trackName },
});
const participant: Participant = { userId: 'me', displayName: 'me', sfuSessionId: 'sfu-me' };

/** Wait for the hook to open its socket, then accept the upgrade so the frames it sends reach the wire. */
async function waitForSocket(): Promise<FakeWebSocket> {
  await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
  const socket = sockets[sockets.length - 1];
  act(() => socket.open());
  return socket;
}

// A macrotask, not another microtask: it runs only after every microtask already queued has drained, so it
// reliably observes the far side of a chain of awaits (resolveUrl -> getUserMedia) regardless of its depth.
const flushMicrotasks = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

let getUserMedia: Mock;
let originalMediaDevices: MediaDevices | undefined;

describe('useRealtimeRoom', () => {
  beforeEach(() => {
    getUserMedia = vi.fn<MediaDevices['getUserMedia']>(async (): Promise<MediaStream> => fakeMediaStream());
    originalMediaDevices = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection);
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('WebSocket', FakeWebSocket);
    peerConnections.length = 0;
    sockets.length = 0;
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: originalMediaDevices, configurable: true });
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('starts connecting and asks the caller for the url exactly once', async () => {
    let calls = 0;
    const resolveUrl = async (): Promise<string> => {
      calls += 1;
      return 'wss://room/ws?token=t';
    };

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl }));

    expect(result.current.status).toBe('connecting');
    await waitForSocket();
    expect(calls).toBe(1);
  });

  it('reports an error status when the url cannot be resolved', async () => {
    const { result } = renderHook(() =>
      useRealtimeRoom({
        resolveUrl: async (): Promise<string> => {
          throw new Error('no ticket');
        },
      }),
    );

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('generic');
    // Discriminates this from any other failure on the connect path: it never got past resolveUrl.
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('leaves on demand', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));

    act(() => result.current.leave());

    await waitFor(() => expect(result.current.status).toBe('left'));
  });

  it('closes the peer connection it opened when it leaves', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    await waitForSocket();
    const connection = latestPeerConnection();

    act(() => result.current.leave());

    // The one path to `closed`, so without it a teardown that drops `pc.close()` leaves the camera live.
    expect(connection.signalingState).toBe('closed');
  });

  it('joins as soon as the socket opens', async () => {
    renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));

    const socket = await waitForSocket();

    expect(socket.sentFrames).toContainEqual({ type: 'join' });
  });

  it('publishes the tracks the offer negotiated and reports the room joined', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    const socket = await waitForSocket();

    act(() => {
      socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
    });

    await waitFor(() => expect(result.current.status).toBe('joined'));
    expect(socket.sentFrames).toContainEqual({
      type: 'publish',
      sdp: 'offer-sdp',
      tracks: [
        { mid: '0', trackName: 'audio-track', kind: 'audio' },
        { mid: '1', trackName: 'video-track', kind: 'video' },
      ],
    });
  });

  it('leaves no roster behind when it leaves', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    const socket = await waitForSocket();

    act(() => {
      socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
    });
    expect(result.current.state.roster).toHaveLength(1);

    act(() => result.current.leave());

    expect(result.current.state).toEqual(initialRoomState);
  });

  it('folds no frame that arrives after it has left into the room state', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    const socket = await waitForSocket();

    act(() => result.current.leave());
    // The close is a request, not an instant: a frame the socket had already read still reaches the handler.
    act(() => socket.deliver({ type: 'roster', roster: [participant] }));

    expect(result.current.state).toEqual(initialRoomState);
    expect(result.current.status).toBe('left');
  });

  it('does not open a connection when it leaves before resolveUrl settles', async () => {
    // Definite assignment: the Promise executor below sets it synchronously, before any test code reads it.
    let settle!: (url: string) => void;
    const resolveUrl = (): Promise<string> =>
      new Promise((resolve) => {
        settle = resolve;
      });

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl }));

    act(() => {
      result.current.leave();
    });
    await waitFor(() => expect(result.current.status).toBe('left'));

    await act(async () => {
      settle('wss://room/ws');
      await flushMicrotasks();
    });

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(sockets).toEqual([]);
  });

  it('does not publish after it leaves while an offer is in flight', async () => {
    // Held open until the test calls leave(), so publish()'s own cancellation is what is under test rather
    // than a race that settles itself.
    let resolveOffer!: (offer: RTCSessionDescriptionInit) => void;
    const offerSpy = vi.spyOn(FakeRTCPeerConnection.prototype, 'createOffer').mockImplementationOnce(
      (): Promise<RTCSessionDescriptionInit> =>
        new Promise((resolve) => {
          resolveOffer = resolve;
        }),
    );

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    const socket = await waitForSocket();

    act(() => {
      socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
    });
    await waitFor(() => expect(offerSpy).toHaveBeenCalled());

    act(() => {
      result.current.leave();
    });

    await act(async () => {
      resolveOffer({ type: 'offer', sdp: 'late-offer' });
      await flushMicrotasks();
    });

    expect(socket.sentFrames).not.toContainEqual(expect.objectContaining({ type: 'publish' }));
  });

  describe('negotiation rejections', () => {
    it('surfaces a publish failure as error without ending the connection', async () => {
      vi.spyOn(FakeRTCPeerConnection.prototype, 'createOffer').mockImplementationOnce(
        (): Promise<RTCSessionDescriptionInit> => Promise.reject(new Error('negotiation failed')),
      );

      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => {
        socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
      });

      await waitFor(() => expect(result.current.error).toBe('generic'));
      // The room stays up: a failed publish is not a dead room, matching the server half's own posture of
      // reporting `{ type: 'error' }` without closing. leave() was never called, so nothing else changed.
      expect(result.current.status).not.toBe('error');
      expect(socket.sentFrames).not.toContainEqual(expect.objectContaining({ type: 'leave' }));
    });

    it('swallows a negotiation rejection that arrives after it has already left', async () => {
      let rejectOffer!: (reason: unknown) => void;
      const offerSpy = vi.spyOn(FakeRTCPeerConnection.prototype, 'createOffer').mockImplementationOnce(
        (): Promise<RTCSessionDescriptionInit> =>
          new Promise((_resolve, reject) => {
            rejectOffer = reject;
          }),
      );

      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => {
        socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
      });
      await waitFor(() => expect(offerSpy).toHaveBeenCalled());

      act(() => {
        result.current.leave();
      });

      await act(async () => {
        rejectOffer(new Error('negotiation failed'));
        await flushMicrotasks();
      });

      // We caused this rejection by tearing down; reporting our own teardown as a room error would be a lie.
      expect(result.current.error).toBeNull();
      expect(result.current.status).toBe('left');
    });
  });

  describe('server error frames', () => {
    it('surfaces a server error without ending the room', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'error', code: 'bad-message' }));

      expect(result.current.error).toBe('generic');
      // The server half answers an unrecognized frame with `{ type: 'error' }` and keeps the socket open, so
      // the client half must not render a dead room. leave() was never called and no close was requested.
      expect(result.current.status).not.toBe('error');
      expect(socket.readyState).not.toBe(FakeWebSocket.CLOSED);
    });

    it('maps the room-full code to its own error', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'error', code: 'room-full' }));

      expect(result.current.error).toBe('full');
    });
  });

  describe('a socket that drops', () => {
    it('reports the room left when the close carries nothing to explain it', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.close());

      expect({ status: result.current.status, error: result.current.error }).toEqual({
        status: 'left',
        error: null,
      });
    });

    it('keeps the error that explains the close rather than reporting the room left', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      // One act, so nothing renders between the two: the room refuses the join and drops the socket in the
      // same turn, which is the case a mirror of `error` written on commit would still read as empty.
      act(() => {
        socket.deliver({ type: 'error', code: 'room-full' });
        socket.close();
      });

      // `left` here renders "you left the room" to someone who never got in, over the reason they did not.
      expect({ status: result.current.status, error: result.current.error }).toEqual({
        status: 'connecting',
        error: 'full',
      });
    });
  });

  describe('answer routing', () => {
    it('applies a publish answer to the offer it completes', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => {
        socket.deliver({ type: 'welcome', self: participant, roster: [participant] });
      });
      await waitFor(() => expect(socket.sentFrames).toContainEqual(expect.objectContaining({ type: 'publish' })));

      act(() => {
        socket.deliver({ type: 'answer', context: 'publish', sdp: 'sfu-answer' });
      });
      await act(async () => flushMicrotasks());

      expect(result.current.error).toBeNull();
    });

    it('answers a subscribe offer and renegotiates', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'answer', context: 'subscribe', sdp: 'sfu-offer' }));

      await waitFor(() => expect(socket.sentFrames).toContainEqual({ type: 'renegotiate', sdp: 'answer-sdp' }));
    });

    it('treats a renegotiate answer as an ack rather than an SDP to apply', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'answer', context: 'subscribe', sdp: 'sfu-offer' }));
      await waitFor(() => expect(socket.sentFrames).toContainEqual({ type: 'renegotiate', sdp: 'answer-sdp' }));

      // The server echoes the client's own answer back as the ack. Applying it would be an `answer` set on
      // a connection the previous step already returned to `stable`, which rejects and reports a room error.
      act(() => socket.deliver({ type: 'answer', context: 'renegotiate', sdp: 'answer-sdp' }));
      await act(async () => flushMicrotasks());

      expect(result.current.error).toBeNull();
    });
  });

  describe('autoSubscribe', () => {
    it('subscribes to an advertised track when left unset', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));

      expect(socket.sentFrames).toContainEqual(pullOf(videoTrack));
    });

    it('subscribes to an advertised track when set to true', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe: true }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));

      expect(socket.sentFrames).toContainEqual(pullOf(videoTrack));
    });

    it('does not subscribe when set to false', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe: false }));
      const socket = await waitForSocket();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));

      expect(socket.sentFrames).not.toContainEqual(pullOf(videoTrack));
    });

    it('subscribes only to the tracks a predicate accepts', async () => {
      const autoSubscribe = (track: RemoteTrack): boolean => track.kind === 'video';
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe }));
      const socket = await waitForSocket();

      act(() => {
        socket.deliver({ type: 'track-available', track: videoTrack });
        socket.deliver({ type: 'track-available', track: audioTrack });
      });

      expect(socket.sentFrames).toContainEqual(pullOf(videoTrack));
      expect(socket.sentFrames).not.toContainEqual(pullOf(audioTrack));
    });
  });

  describe('local media controls', () => {
    it('exposes the acquired stream as the local stream', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));

      await waitFor(() => expect(result.current.localStream).not.toBeNull());

      expect(result.current.localStream?.getTracks().map((track) => track.kind)).toEqual(['audio', 'video']);
    });

    it('disables only the audio tracks while muted, and re-enables them', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      await waitFor(() => expect(result.current.localStream).not.toBeNull());
      const stream = result.current.localStream as MediaStream;

      act(() => result.current.toggleMute());

      expect(result.current.isMuted).toBe(true);
      expect(stream.getAudioTracks().map((track) => track.enabled)).toEqual([false]);
      expect(stream.getVideoTracks().map((track) => track.enabled)).toEqual([true]);

      act(() => result.current.toggleMute());

      expect(result.current.isMuted).toBe(false);
      expect(stream.getAudioTracks().map((track) => track.enabled)).toEqual([true]);
    });

    it('disables only the video tracks while the camera is off, and re-enables them', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      await waitFor(() => expect(result.current.localStream).not.toBeNull());
      const stream = result.current.localStream as MediaStream;

      act(() => result.current.toggleCamera());

      expect(result.current.isCameraOff).toBe(true);
      expect(stream.getVideoTracks().map((track) => track.enabled)).toEqual([false]);
      expect(stream.getAudioTracks().map((track) => track.enabled)).toEqual([true]);

      act(() => result.current.toggleCamera());

      expect(result.current.isCameraOff).toBe(false);
      expect(stream.getVideoTracks().map((track) => track.enabled)).toEqual([true]);
    });
  });

  describe('a superseded connect attempt', () => {
    it('opens no connection from an attempt a rejoin superseded during resolveUrl', async () => {
      let settleFirst!: (url: string) => void;
      let attempts = 0;
      const resolveUrl = (): Promise<string> => {
        attempts += 1;
        return attempts === 1
          ? new Promise<string>((resolve) => {
              settleFirst = resolve;
            })
          : Promise.resolve('wss://room/ws?attempt=2');
      };

      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl }));
      act(() => {
        result.current.rejoin();
      });
      const second = await waitForSocket();

      await act(async () => {
        settleFirst('wss://room/ws?attempt=1');
        await flushMicrotasks();
      });

      // The superseded attempt owns none of the refs, so the surviving socket is still the one the
      // rejoin opened - a second construction here would have left it unreachable to teardown().
      expect(sockets).toHaveLength(1);
      expect(second.readyState).not.toBe(FakeWebSocket.CLOSED);
    });

    it('stops the media of an attempt a rejoin superseded during getUserMedia', async () => {
      let settleMedia!: (stream: MediaStream) => void;
      const abandoned = new FakeMediaStream([fakeTrack('audio'), fakeTrack('video')]) as unknown as MediaStream;
      getUserMedia.mockImplementationOnce(
        (): Promise<MediaStream> =>
          new Promise((resolve) => {
            settleMedia = resolve;
          }),
      );

      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));

      act(() => {
        result.current.rejoin();
      });
      await waitForSocket();

      await act(async () => {
        settleMedia(abandoned);
        await flushMicrotasks();
      });

      expect(sockets).toHaveLength(1);
      expect(result.current.localStream).not.toBe(abandoned);
      abandoned.getTracks().forEach((track) => expect(track.stop).toHaveBeenCalled());
    });

    it('opens one connection under StrictMode, whose setup runs twice around a cleanup', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }), {
        wrapper: StrictMode,
      });

      const socket = await waitForSocket();
      await act(async () => flushMicrotasks());

      expect(sockets).toHaveLength(1);
      expect(socket.readyState).not.toBe(FakeWebSocket.CLOSED);
      expect(result.current.localStream).not.toBeNull();
    });
  });

  describe('remote tracks', () => {
    it("attaches a pulled track to its owner's stream", async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();
      const connection = latestPeerConnection();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));
      act(() => connection.emitTrack(fakeTrack('video')));

      expect(
        result.current.remoteStreams
          .get('alice')
          ?.getTracks()
          .map((track) => track.kind),
      ).toEqual(['video']);
    });

    it("drops an owner's stream when they leave the room", async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();
      const connection = latestPeerConnection();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));
      act(() => connection.emitTrack(fakeTrack('video')));
      act(() => socket.deliver({ type: 'participant-left', userId: 'alice' }));

      expect(result.current.remoteStreams.has('alice')).toBe(false);
    });

    it("gives an owner's stream a new identity when a second track arrives", async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();
      const connection = latestPeerConnection();

      act(() => socket.deliver({ type: 'track-available', track: videoTrack }));
      act(() => connection.emitTrack(fakeTrack('video')));
      const first = result.current.remoteStreams.get('alice');

      act(() => socket.deliver({ type: 'track-available', track: audioTrack }));
      act(() => connection.emitTrack(fakeTrack('audio')));
      const second = result.current.remoteStreams.get('alice');

      // A consumer memoizing on the stream renders the second track only if the identity changed.
      expect(second).not.toBe(first);
      expect(second?.getTracks().map((track) => track.kind)).toEqual(['video', 'audio']);
      expect(first?.getTracks().map((track) => track.kind)).toEqual(['video']);
    });
  });

  describe('the fields an exit clears', () => {
    it('clears every field of the room it left, not three of five', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const socket = await waitForSocket();
      await waitFor(() => expect(result.current.localStream).not.toBeNull());

      act(() => result.current.toggleMute());
      act(() => result.current.toggleCamera());
      act(() => socket.deliver({ type: 'error', code: 'room-full' }));

      act(() => result.current.leave());

      // A UI branching on `error` renders "this room is full" for a deliberate exit, and one branching on
      // `isMuted` shows the microphone crossed out in a room the user is no longer in.
      expect({
        status: result.current.status,
        error: result.current.error,
        isMuted: result.current.isMuted,
        isCameraOff: result.current.isCameraOff,
      }).toEqual({ status: 'left', error: null, isMuted: false, isCameraOff: false });
    });

    it('clears them again on the way into a rejoin, before any media is acquired', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      await waitForSocket();
      await waitFor(() => expect(result.current.localStream).not.toBeNull());

      act(() => result.current.toggleMute());
      act(() => result.current.rejoin());

      // Not after getUserMedia settles: between the two the UI renders a room that is connecting and muted.
      expect(result.current.isMuted).toBe(false);
    });
  });

  describe('rejoin', () => {
    it('opens a fresh connection and clears the room it left', async () => {
      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const first = await waitForSocket();
      act(() => {
        first.deliver({ type: 'welcome', self: participant, roster: [participant] });
      });
      act(() => result.current.leave());

      act(() => result.current.rejoin());
      await waitFor(() => expect(sockets).toHaveLength(2));

      expect(await waitForSocket()).not.toBe(first);
      expect(first.readyState).toBe(FakeWebSocket.CLOSED);
      expect(result.current.state).toEqual(initialRoomState);
      expect(result.current.status).toBe('connecting');
    });
  });
});
