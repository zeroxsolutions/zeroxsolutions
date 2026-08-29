import { act, renderHook, waitFor } from '@testing-library/react';
import type { Participant, RemoteTrack } from '@zeroxsolutions/realtime';
import type { Mock } from 'vitest';

import type { SignalingHandlers } from '../transport/types.js';
import { SignalingClient } from '../transport/signaling-client.js';
import { useRealtimeRoom } from './use-realtime-room.js';

// Replaces the transport entirely: jsdom has no RTCPeerConnection or mediaDevices, so the hook's own
// contract with SignalingClient (constructor args, handlers, what it sends) is what these specs exercise.
// The implementation is a `function`, not an arrow: vitest only runs a mock's implementation through `new`
// (rather than falling back to an empty instance) when it can be constructed, which an arrow function cannot.
vi.mock('../transport/signaling-client.js', () => ({
  SignalingClient: vi.fn(function (_url: string, handlers: SignalingHandlers): FakeSignalingInstance {
    return { handlers, send: vi.fn(), close: vi.fn() };
  }),
}));

/** What the mocked `SignalingClient` constructor hands back - the handlers the hook registered, plus spies. */
interface FakeSignalingInstance {
  readonly handlers: SignalingHandlers;
  readonly send: Mock;
  readonly close: Mock;
}

const signaling = vi.mocked(SignalingClient);

function fakeMediaStream(): MediaStream {
  return { getTracks: (): MediaStreamTrack[] => [] } as unknown as MediaStream;
}

// jsdom has no RTCPeerConnection at all. addEventListener/close cover every happy-path test; the rest
// (createOffer etc.) exist so the leave-during-publish case below can drive publish() to completion.
// The negotiation methods are regular prototype methods, not fields, so a test can vi.spyOn one of them.
class FakeRTCPeerConnection {
  addEventListener = (): void => undefined;
  close = (): void => undefined;
  addTrack = (): void => undefined;

  getTransceivers(): RTCRtpTransceiver[] {
    return [];
  }

  createOffer(): Promise<RTCSessionDescriptionInit> {
    return Promise.resolve({ type: 'offer', sdp: 'offer-sdp' });
  }

  setLocalDescription(): Promise<void> {
    return Promise.resolve();
  }

  setRemoteDescription(): Promise<void> {
    return Promise.resolve();
  }

  createAnswer(): Promise<RTCSessionDescriptionInit> {
    return Promise.resolve({ type: 'answer', sdp: 'answer-sdp' });
  }
}

const resolveImmediately = async (): Promise<string> => 'wss://room/ws';

const videoTrack: RemoteTrack = { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'cam', kind: 'video' };
const audioTrack: RemoteTrack = { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'mic', kind: 'audio' };
const participant: Participant = { userId: 'me', displayName: 'me', sfuSessionId: 'sfu-me' };

/** Wait for the hook to have constructed its SignalingClient, then return the latest captured instance. */
async function waitForSignaling(): Promise<FakeSignalingInstance> {
  await waitFor(() => expect(signaling).toHaveBeenCalled());
  return signaling.mock.results[signaling.mock.results.length - 1].value as unknown as FakeSignalingInstance;
}

// A macrotask, not another microtask: it runs only after every microtask already queued has drained, so it
// reliably observes the far side of a chain of awaits (resolveUrl -> getUserMedia) regardless of its depth.
const flushMicrotasks = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

let getUserMedia: Mock;
let originalMediaDevices: MediaDevices | undefined;

describe('useRealtimeRoom', () => {
  beforeEach(() => {
    getUserMedia = vi.fn(async (): Promise<MediaStream> => fakeMediaStream());
    originalMediaDevices = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection);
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
    // Wait for the whole connect attempt to land before counting: resolveUrl is called synchronously as
    // connect()'s first statement, so checking `calls` before this would only ever observe the first call,
    // even if a later step in the same attempt called resolveUrl again.
    await waitForSignaling();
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
    expect(signaling).not.toHaveBeenCalled();
  });

  it('does not publish after it leaves while an offer is in flight', async () => {
    // Deferred like resolveUrl's own pending promise above: held open until the test calls leave(), so the
    // guard added to publish() - not just connect() - is what's under test, not a race that resolves itself.
    let resolveOffer!: (offer: RTCSessionDescriptionInit) => void;
    const offerSpy = vi.spyOn(FakeRTCPeerConnection.prototype, 'createOffer').mockImplementationOnce(
      (): Promise<RTCSessionDescriptionInit> =>
        new Promise((resolve) => {
          resolveOffer = resolve;
        }),
    );

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
    const instance = await waitForSignaling();

    act(() => {
      instance.handlers.onMessage({ type: 'welcome', self: participant, roster: [participant] });
    });
    await waitFor(() => expect(offerSpy).toHaveBeenCalled());

    act(() => {
      result.current.leave();
    });

    await act(async () => {
      resolveOffer({ type: 'offer', sdp: 'late-offer' });
      await flushMicrotasks();
    });

    expect(instance.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'publish' }));
  });

  describe('negotiation rejections', () => {
    it('surfaces a publish failure as error without ending the connection', async () => {
      vi.spyOn(FakeRTCPeerConnection.prototype, 'createOffer').mockImplementationOnce(
        (): Promise<RTCSessionDescriptionInit> => Promise.reject(new Error('negotiation failed')),
      );

      const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const instance = await waitForSignaling();

      act(() => {
        instance.handlers.onMessage({ type: 'welcome', self: participant, roster: [participant] });
      });

      await waitFor(() => expect(result.current.error).toBe('generic'));
      // The room stays up: a failed publish is not a dead room, matching the server half's own posture of
      // reporting `{ type: 'error' }` without closing. leave() was never called, so nothing else changed.
      expect(result.current.status).not.toBe('error');
      expect(instance.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'leave' }));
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
      const instance = await waitForSignaling();

      act(() => {
        instance.handlers.onMessage({ type: 'welcome', self: participant, roster: [participant] });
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

  describe('autoSubscribe', () => {
    it('subscribes to an advertised track when left unset', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately }));
      const instance = await waitForSignaling();

      act(() => instance.handlers.onMessage({ type: 'track-available', track: videoTrack }));

      expect(instance.send).toHaveBeenCalledWith({ type: 'subscribe', track: videoTrack });
    });

    it('subscribes to an advertised track when set to true', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe: true }));
      const instance = await waitForSignaling();

      act(() => instance.handlers.onMessage({ type: 'track-available', track: videoTrack }));

      expect(instance.send).toHaveBeenCalledWith({ type: 'subscribe', track: videoTrack });
    });

    it('does not subscribe when set to false', async () => {
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe: false }));
      const instance = await waitForSignaling();

      act(() => instance.handlers.onMessage({ type: 'track-available', track: videoTrack }));

      expect(instance.send).not.toHaveBeenCalledWith({ type: 'subscribe', track: videoTrack });
    });

    it('subscribes only to the tracks a predicate accepts', async () => {
      const autoSubscribe = (track: RemoteTrack): boolean => track.kind === 'video';
      renderHook(() => useRealtimeRoom({ resolveUrl: resolveImmediately, autoSubscribe }));
      const instance = await waitForSignaling();

      act(() => {
        instance.handlers.onMessage({ type: 'track-available', track: videoTrack });
        instance.handlers.onMessage({ type: 'track-available', track: audioTrack });
      });

      expect(instance.send).toHaveBeenCalledWith({ type: 'subscribe', track: videoTrack });
      expect(instance.send).not.toHaveBeenCalledWith({ type: 'subscribe', track: audioTrack });
    });
  });
});
