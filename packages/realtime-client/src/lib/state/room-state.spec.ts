import type { Participant, RemoteTrack, ServerMessage } from '@zeroxsolutions/realtime';
import { initialRoomState, reduceRoomState } from './room-state.js';

// The pure reducer needs no WebRTC/WebSocket runtime; covers the presence contract and the track table plus pass-through of negotiation signals.

function participant(userId: string): Participant {
  return { userId, displayName: `User ${userId}`, sfuSessionId: `sfu-${userId}` };
}

function track(ownerUserId: string, trackName: string): RemoteTrack {
  return { ownerUserId, sfuSessionId: `sfu-${ownerUserId}`, trackName, kind: 'video' };
}

describe('reduceRoomState', () => {
  it('seeds self and the roster from welcome', () => {
    const self = participant('u1');
    const message: ServerMessage = { type: 'welcome', self, roster: [self, participant('u2')] };

    const next = reduceRoomState(initialRoomState, message);

    expect(next.self).toEqual(self);
    expect(next.roster.map((p) => p.userId)).toEqual(['u1', 'u2']);
  });

  it('replaces the roster on a roster update', () => {
    const seeded = reduceRoomState(initialRoomState, {
      type: 'welcome',
      self: participant('u1'),
      roster: [participant('u1')],
    });

    const next = reduceRoomState(seeded, {
      type: 'roster',
      roster: [participant('u1'), participant('u2'), participant('u3')],
    });

    expect(next.roster.map((p) => p.userId)).toEqual(['u1', 'u2', 'u3']);
    // self is preserved across a roster update.
    expect(next.self?.userId).toBe('u1');
  });

  it('appends an advertised remote track', () => {
    const next = reduceRoomState(initialRoomState, { type: 'track-available', track: track('u2', 'cam') });

    expect(next.remoteTracks).toHaveLength(1);
    expect(next.remoteTracks[0]?.ownerUserId).toBe('u2');
  });

  it('is idempotent for a redelivered track-available', () => {
    const once = reduceRoomState(initialRoomState, { type: 'track-available', track: track('u2', 'cam') });
    const twice = reduceRoomState(once, { type: 'track-available', track: track('u2', 'cam') });

    expect(twice.remoteTracks).toHaveLength(1);
    // The unchanged state is returned by reference - no needless re-render.
    expect(twice).toBe(once);
  });

  it('drops the participant and its tracks on participant-left', () => {
    let state = reduceRoomState(initialRoomState, {
      type: 'welcome',
      self: participant('u1'),
      roster: [participant('u1'), participant('u2')],
    });
    state = reduceRoomState(state, { type: 'track-available', track: track('u2', 'cam') });

    const next = reduceRoomState(state, { type: 'participant-left', userId: 'u2' });

    expect(next.roster.map((p) => p.userId)).toEqual(['u1']);
    expect(next.remoteTracks).toHaveLength(0);
  });

  it('passes negotiation and error signals through unchanged', () => {
    const seeded = reduceRoomState(initialRoomState, {
      type: 'welcome',
      self: participant('u1'),
      roster: [participant('u1')],
    });

    expect(reduceRoomState(seeded, { type: 'answer', context: 'publish', sdp: 'v=0' })).toBe(seeded);
    expect(reduceRoomState(seeded, { type: 'error', code: 'bad' })).toBe(seeded);
  });
});
