import type { Participant } from '../protocol/index.js';
import type { PresenceConnection } from './types.js';
import { departureDispatches, isInRoom, joinDispatches, rosterOf } from './roster.js';

const participant = (userId: string): Participant => ({
  userId,
  displayName: userId,
  sfuSessionId: `sfu-${userId}`,
});

const connection = (userId: string, joined: boolean): PresenceConnection => ({
  participant: participant(userId),
  joined,
  publishedTracks: [],
});

describe('isInRoom', () => {
  it('holds for a connection that has completed its join', () => {
    expect(isInRoom(connection('alice', true))).toBe(true);
  });

  it('refuses a connection that has not joined, so nothing addressed to the room reaches it', () => {
    expect(isInRoom(connection('alice', false))).toBe(false);
  });

  it('refuses a socket carrying no attachment at all', () => {
    expect(isInRoom(null)).toBe(false);
  });
});

describe('rosterOf', () => {
  it('lists only the connections that have joined', () => {
    const roster = rosterOf([connection('alice', true), connection('bob', false), connection('carol', true)]);

    expect(roster.map((entry) => entry.userId)).toEqual(['alice', 'carol']);
  });

  it('is empty when no connection has joined', () => {
    expect(rosterOf([connection('alice', false)])).toEqual([]);
  });
});

describe('joinDispatches', () => {
  it('welcomes the joiner with its own participant and the full roster, then broadcasts the roster', () => {
    const self = participant('alice');
    const roster = [self, participant('bob')];

    const dispatches = joinDispatches(self, roster);

    expect(dispatches).toEqual([
      { audience: 'self', message: { type: 'welcome', self, roster } },
      { audience: 'broadcast', message: { type: 'roster', roster } },
    ]);
  });
});

describe('departureDispatches', () => {
  it('broadcasts the remaining roster and announces the departure when the user is fully gone', () => {
    const departed = participant('alice');
    const remaining = [participant('bob')];

    const dispatches = departureDispatches(departed, remaining);

    expect(dispatches).toEqual([
      { audience: 'broadcast', message: { type: 'roster', roster: remaining } },
      { audience: 'broadcast', message: { type: 'participant-left', userId: 'alice' } },
    ]);
  });

  it('omits participant-left when the departing user still has another connection', () => {
    const departed = participant('alice');
    const remaining = [participant('alice'), participant('bob')];

    const dispatches = departureDispatches(departed, remaining);

    expect(dispatches).toEqual([{ audience: 'broadcast', message: { type: 'roster', roster: remaining } }]);
  });
});
