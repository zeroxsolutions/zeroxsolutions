import type { LocalTrack, Participant, RemoteTrack } from '../protocol/index.js';
import type { PresenceConnection } from './types.js';
import {
  existingTracksDispatches,
  publishDispatches,
  publishedTracksOf,
  recordPublishedTracks,
  renegotiateDispatches,
  subscribeDispatches,
} from './tracks.js';

const participant = (userId: string): Participant => ({
  userId,
  displayName: userId,
  sfuSessionId: `sfu-${userId}`,
});

const localTrack = (trackName: string, kind: 'audio' | 'video'): LocalTrack => ({
  mid: '0',
  trackName,
  kind,
});

const connection = (userId: string, joined: boolean, publishedTracks: RemoteTrack[] = []): PresenceConnection => ({
  participant: participant(userId),
  joined,
  publishedTracks,
});

const aliceCam: RemoteTrack = {
  ownerUserId: 'alice',
  sfuSessionId: 'sfu-alice',
  trackName: 'cam',
  kind: 'video',
};

describe('recordPublishedTracks', () => {
  it('maps a publisher local tracks to owned remote tracks on its SFU session', () => {
    expect(
      recordPublishedTracks(participant('alice'), [localTrack('cam', 'video'), localTrack('mic', 'audio')]),
    ).toEqual([
      { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'cam', kind: 'video' },
      { ownerUserId: 'alice', sfuSessionId: 'sfu-alice', trackName: 'mic', kind: 'audio' },
    ]);
  });
});

describe('publishedTracksOf', () => {
  it('collects the tracks of every joined connection', () => {
    expect(publishedTracksOf([connection('alice', true, [aliceCam]), connection('bob', true, [])])).toEqual([aliceCam]);
  });

  it('excludes tracks of a connection that has not joined', () => {
    expect(publishedTracksOf([connection('alice', false, [aliceCam])])).toEqual([]);
  });

  it('drops a departed participant tracks - the reconstruction only sees the remaining connections', () => {
    const present = [connection('alice', true, [aliceCam]), connection('bob', true, [])];
    expect(publishedTracksOf(present)).toEqual([aliceCam]);

    // alice's socket is gone (left/dropped), so the Durable Object reconstructs from bob's socket alone.
    const afterAliceLeaves = [connection('bob', true, [])];
    expect(publishedTracksOf(afterAliceLeaves)).toEqual([]);
  });
});

describe('publishDispatches', () => {
  it('answers the publisher and advertises each new track to the others', () => {
    expect(publishDispatches([aliceCam], 'answer-sdp')).toEqual([
      { audience: 'self', message: { type: 'answer', context: 'publish', sdp: 'answer-sdp' } },
      { audience: 'others', message: { type: 'track-available', track: aliceCam } },
    ]);
  });
});

describe('existingTracksDispatches', () => {
  it('tells a late joiner about each already-published track, to itself only', () => {
    expect(existingTracksDispatches([aliceCam])).toEqual([
      { audience: 'self', message: { type: 'track-available', track: aliceCam } },
    ]);
  });

  it('emits nothing when the room has no published tracks', () => {
    expect(existingTracksDispatches([])).toEqual([]);
  });
});

describe('subscribeDispatches', () => {
  it('routes the SFU offer back to the subscriber under the subscribe context', () => {
    expect(subscribeDispatches('sfu-offer')).toEqual([
      { audience: 'self', message: { type: 'answer', context: 'subscribe', sdp: 'sfu-offer' } },
    ]);
  });
});

describe('renegotiateDispatches', () => {
  it('acknowledges the renegotiation to the sender under the renegotiate context', () => {
    expect(renegotiateDispatches('client-answer')).toEqual([
      { audience: 'self', message: { type: 'answer', context: 'renegotiate', sdp: 'client-answer' } },
    ]);
  });
});
