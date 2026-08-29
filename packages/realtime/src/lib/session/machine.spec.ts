import { createRealtime } from './machine.js';
import type { Realtime } from './machine.js';
import type { IRealtimeProvider } from '../provider/index.js';
import type { Participant, RemoteTrack } from '../protocol/index.js';
import type { PresenceConnection } from '../presence/index.js';

const participant = (userId: string): Participant => ({ userId, displayName: userId, sfuSessionId: `sfu-${userId}` });
const connection = (
  userId: string,
  joined: boolean,
  publishedTracks: readonly RemoteTrack[] = [],
): PresenceConnection => ({
  participant: participant(userId),
  joined,
  publishedTracks,
});
const trackOf = (userId: string, trackName: string): RemoteTrack => ({
  ownerUserId: userId,
  sfuSessionId: `sfu-${userId}`,
  trackName,
  kind: 'video',
});

// Annotated rather than inlined into the cast below: the overrides need that cast to widen the spread, and
// the cast is what let two of these results drift from the shapes the port declares.
const stubProvider: IRealtimeProvider = {
  appId: 'app-1',
  createSession: async () => ({ sessionId: 'sfu-1' }),
  publishTracks: async () => ({ answerSdp: 'answer-sdp', trackNames: [] }),
  subscribeTrack: async () => ({ offerSdp: 'sfu-offer', requiresImmediateRenegotiation: false }),
  renegotiate: async () => undefined,
  closeTracks: async () => undefined,
};

const provider = (overrides: Partial<IRealtimeProvider> = {}): IRealtimeProvider =>
  ({ ...stubProvider, ...overrides }) as IRealtimeProvider;

const realtime = (p = provider()): Realtime => createRealtime({ provider: p });

describe('createRealtime onFrame', () => {
  it('answers an unrecognized frame with bad-message and keeps the connection', async () => {
    const result = await realtime().onFrame({ type: 'raise-hand' }, connection('alice', true), []);

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' } },
    ]);
  });

  it('answers a known frame carrying an unknown key with bad-message, keeping the connection', async () => {
    const result = await realtime().onFrame({ type: 'leave', role: 'host' }, connection('alice', true), []);

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'bad-message', detail: 'unrecognized signaling message' } },
    ]);
  });

  it('marks the connection joined and welcomes it', async () => {
    const result = await realtime().onFrame({ type: 'join' }, connection('alice', false), []);

    expect(result.connection?.joined).toBe(true);
    expect(result.dispatches[0]).toEqual({
      audience: 'self',
      message: { type: 'welcome', self: participant('alice'), roster: [participant('alice')] },
    });
  });

  it('records published tracks onto the connection and answers the publisher', async () => {
    const result = await realtime().onFrame(
      { type: 'publish', sdp: 'offer', tracks: [{ mid: '0', trackName: 'cam', kind: 'video' }] },
      connection('alice', true),
      [],
    );

    expect(result.connection?.publishedTracks).toEqual([
      { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'cam', kind: 'video' },
    ]);
    expect(result.dispatches[0]).toEqual({
      audience: 'self',
      message: { type: 'answer', context: 'publish', sdp: 'answer-sdp' },
    });
  });

  it('refuses a publish that would take the connection past the advertised-track cap', async () => {
    const advertised = Array.from({ length: 8 }, (_, index) => trackOf('alice', `cam-${index}`));
    const push = vi.fn(async () => ({ answerSdp: 'answer-sdp', trackNames: [] }));

    const result = await realtime(provider({ publishTracks: push })).onFrame(
      { type: 'publish', sdp: 'offer', tracks: [{ mid: '0', trackName: 'one-too-many', kind: 'video' }] },
      connection('alice', true, advertised),
      [],
    );

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      {
        audience: 'self',
        message: { type: 'error', code: 'track-limit', detail: 'too many published tracks on this connection' },
      },
    ]);
    // The refusal is what bounds the table: an unchanged connection is the one that is stored back.
    expect(result.connection).toBeUndefined();
    expect(push).not.toHaveBeenCalled();
  });

  it('brokers a subscribe for a track the room advertised', async () => {
    const track = trackOf('bob', 'cam');
    const result = await realtime().onFrame({ type: 'subscribe', track }, connection('alice', true), [
      connection('bob', true, [track]),
    ]);

    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'answer', context: 'subscribe', sdp: 'sfu-offer' } },
    ]);
  });

  it('brokers a subscribe naming only the session and track the pull needs', async () => {
    const track = trackOf('bob', 'cam');
    const result = await realtime().onFrame(
      { type: 'subscribe', track: { sfuSessionId: track.sfuSessionId, trackName: track.trackName } },
      connection('alice', true),
      [connection('bob', true, [track])],
    );

    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'answer', context: 'subscribe', sdp: 'sfu-offer' } },
    ]);
  });

  it('refuses a subscribe for a track the room never advertised', async () => {
    const pull = vi.fn(async () => ({ offerSdp: 'sfu-offer', requiresImmediateRenegotiation: false }));
    const result = await realtime(provider({ subscribeTrack: pull })).onFrame(
      { type: 'subscribe', track: trackOf('bob', 'cam') },
      connection('alice', true),
      [connection('bob', true)],
    );

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'unknown-track', detail: 'no such track in this room' } },
    ]);
    // The refusal is what stops the pull: without it the caller names any SFU session and track it can guess.
    expect(pull).not.toHaveBeenCalled();
  });

  it('refuses a subscribe naming a track published by a connection that has not joined', async () => {
    const track = trackOf('bob', 'cam');
    const result = await realtime().onFrame({ type: 'subscribe', track }, connection('alice', true), [
      connection('bob', false, [track]),
    ]);

    expect(result.dispatches[0].message).toEqual({
      type: 'error',
      code: 'unknown-track',
      detail: 'no such track in this room',
    });
  });

  it('reports media-failed when the provider throws, without closing', async () => {
    const failing = provider({
      publishTracks: async () => {
        throw new Error('sfu down');
      },
    });
    const result = await realtime(failing).onFrame(
      { type: 'publish', sdp: 'offer', tracks: [] },
      connection('alice', true),
      [],
    );

    expect(result.close).toBeUndefined();
    expect(result.dispatches).toEqual([
      { audience: 'self', message: { type: 'error', code: 'media-failed', detail: 'publish negotiation failed' } },
    ]);
  });

  it('asks the transport to close on leave, after telling the room', async () => {
    const result = await realtime().onFrame({ type: 'leave' }, connection('alice', true), [connection('bob', true)]);

    expect(result.close).toEqual({ code: 1000, reason: 'left' });
    expect(result.dispatches.some((d) => d.message.type === 'roster')).toBe(true);
  });
});

describe('createRealtime onDropped', () => {
  it('emits a departure for a joined connection', () => {
    expect(realtime().onDropped(connection('alice', true), []).length).toBeGreaterThan(0);
  });

  it('emits nothing for a connection that never joined', () => {
    expect(realtime().onDropped(connection('alice', false), [])).toEqual([]);
  });
});
