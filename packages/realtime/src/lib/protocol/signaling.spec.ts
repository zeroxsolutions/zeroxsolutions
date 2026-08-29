import { clientMessageSchema, serverMessageSchema } from './signaling.js';

describe('room-protocol signaling', () => {
  it('parses every client message variant', () => {
    const messages = [
      { type: 'join' },
      { type: 'publish', sdp: 'v=0', tracks: [{ mid: '0', trackName: 'cam', kind: 'video' }] },
      { type: 'subscribe', track: { sfuSessionId: 's2', trackName: 'cam' } },
      { type: 'renegotiate', sdp: 'v=0' },
      { type: 'leave' },
    ];
    for (const message of messages) {
      expect(clientMessageSchema.parse(message)).toEqual(message);
    }
  });

  it('parses every server message variant', () => {
    const self = { userId: 'u1', displayName: 'Ann', sfuSessionId: 's1' };
    const messages = [
      { type: 'welcome', self, roster: [self] },
      { type: 'roster', roster: [self] },
      {
        type: 'track-available',
        track: { ownerUserId: 'u2', sfuSessionId: 's2', trackName: 'cam', kind: 'audio' },
      },
      { type: 'answer', context: 'publish', sdp: 'v=0' },
      { type: 'participant-left', userId: 'u2' },
      { type: 'error', code: 'forbidden' },
    ];
    for (const message of messages) {
      expect(serverMessageSchema.parse(message)).toEqual(message);
    }
  });

  it('keeps only the pair a pull reaches the SFU with, from a client echoing the advertisement', () => {
    const echoed = {
      type: 'subscribe',
      track: { ownerUserId: 'u2', sfuSessionId: 's2', trackName: 'cam', kind: 'video' },
    };

    expect(clientMessageSchema.parse(echoed)).toEqual({
      type: 'subscribe',
      track: { sfuSessionId: 's2', trackName: 'cam' },
    });
  });

  it('refuses a frame whose field exceeds its bound', () => {
    const long = (length: number): string => 'x'.repeat(length);
    const frames = [
      { type: 'publish', sdp: long(65537), tracks: [] },
      { type: 'renegotiate', sdp: long(65537) },
      {
        type: 'publish',
        sdp: 'v=0',
        tracks: Array.from({ length: 9 }, () => ({ mid: '0', trackName: 'cam', kind: 'video' })),
      },
      { type: 'publish', sdp: 'v=0', tracks: [{ mid: long(17), trackName: 'cam', kind: 'video' }] },
      { type: 'publish', sdp: 'v=0', tracks: [{ mid: '0', trackName: long(129), kind: 'video' }] },
      { type: 'subscribe', track: { sfuSessionId: long(129), trackName: 'cam' } },
      { type: 'subscribe', track: { sfuSessionId: 's2', trackName: long(129) } },
    ];

    expect(frames.map((frame) => clientMessageSchema.safeParse(frame).success)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('accepts a frame sitting on each bound', () => {
    const long = (length: number): string => 'x'.repeat(length);
    const frames = [
      { type: 'publish', sdp: long(65536), tracks: [] },
      { type: 'renegotiate', sdp: long(65536) },
      {
        type: 'publish',
        sdp: 'v=0',
        tracks: Array.from({ length: 8 }, () => ({ mid: '0', trackName: 'cam', kind: 'video' })),
      },
      { type: 'publish', sdp: 'v=0', tracks: [{ mid: long(16), trackName: long(128), kind: 'video' }] },
      { type: 'subscribe', track: { sfuSessionId: long(128), trackName: long(128) } },
    ];

    expect(frames.map((frame) => clientMessageSchema.safeParse(frame).success)).toEqual([true, true, true, true, true]);
  });

  it('rejects an unknown message type', () => {
    expect(clientMessageSchema.safeParse({ type: 'nope' }).success).toBe(false);
    expect(serverMessageSchema.safeParse({ type: 'nope' }).success).toBe(false);
  });
});

describe('clientMessageSchema', () => {
  it('rejects an unknown frame type rather than widening the union', () => {
    expect(clientMessageSchema.safeParse({ type: 'raise-hand' }).success).toBe(false);
  });

  it('refuses an unknown key on every client frame rather than dropping it', () => {
    const track = { ownerUserId: 'u2', sfuSessionId: 's2', trackName: 'cam', kind: 'video' };
    const frames = [
      { type: 'join', role: 'host' },
      { type: 'publish', sdp: 'v=0', tracks: [], role: 'host' },
      { type: 'subscribe', track, role: 'host' },
      { type: 'renegotiate', sdp: 'v=0', role: 'host' },
      { type: 'leave', role: 'host' },
    ];

    expect(frames.map((frame) => clientMessageSchema.safeParse(frame).success)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
