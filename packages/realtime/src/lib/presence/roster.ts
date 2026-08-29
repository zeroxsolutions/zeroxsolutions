import type { Participant } from '../protocol/index.js';
import type { Dispatch, PresenceConnection } from './types.js';

/** The pure roster/presence reducer - the transport-agnostic core of the Room Durable Object. */

/**
 * Whether a connection is in the room: it completed a `join`. This is the one definition of membership - the
 * roster, the track table and every room-wide dispatch address the same set, so a socket that only opened
 * appears in no roster, publishes nothing pullable, and receives nothing sent to the room.
 */
export function isInRoom(connection: PresenceConnection | null): boolean {
  return connection?.joined === true;
}

/** The live roster: the participants of the connections that have completed a `join` (in registration order). */
export function rosterOf(connections: readonly PresenceConnection[]): Participant[] {
  return connections.filter((connection) => isInRoom(connection)).map((connection) => connection.participant);
}

/** The dispatches for a join: a `welcome` to the joiner alone, and the updated `roster` to every joined socket. */
export function joinDispatches(self: Participant, roster: readonly Participant[]): Dispatch[] {
  return [
    { audience: 'self', message: { type: 'welcome', self, roster: [...roster] } },
    { audience: 'broadcast', message: { type: 'roster', roster: [...roster] } },
  ];
}

/** The dispatches for a participant leaving or a connection dropping: the updated roster, to everyone else. */
export function departureDispatches(departed: Participant, remaining: readonly Participant[]): Dispatch[] {
  const dispatches: Dispatch[] = [{ audience: 'broadcast', message: { type: 'roster', roster: [...remaining] } }];
  const stillPresent = remaining.some((participant) => participant.userId === departed.userId);
  if (!stillPresent) {
    dispatches.push({ audience: 'broadcast', message: { type: 'participant-left', userId: departed.userId } });
  }
  return dispatches;
}
