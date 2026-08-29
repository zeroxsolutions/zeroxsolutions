/**
 * The caller stamp on the hop from the consumer's worker to the room object: the writer and the reader of
 * the one header a participant identity may come from, so neither half can name it differently.
 */

/** Internal to the hop, never a client-facing slot - it is written on the way in and read on the way out. */
const ROOM_USER_HEADER = 'X-Room-User-Id';

/** A copy of `request` carrying `userId` as its caller, whatever caller it arrived with. */
export function stampCaller(request: Request, userId: string): Request {
  const stamped = new Request(request);
  // The stamp IS the strip: `Headers.set` drops every existing value of the name, so no inbound one survives.
  stamped.headers.set(ROOM_USER_HEADER, userId);
  return stamped;
}

/** The caller the hop stamped, or null when the request reached the room without passing one. */
export function callerOf(request: Request): string | null {
  return request.headers.get(ROOM_USER_HEADER);
}
