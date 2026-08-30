/**
 * The caller stamp on the hop from the consumer's worker to the room object: the writer and the reader of
 * the one header a participant identity may come from, so neither half can name it differently.
 */

/** Internal to the hop, never a client-facing slot - it is written on the way in and read on the way out. */
const ROOM_USER_HEADER = 'X-Room-User-Id';

/**
 * The longest caller id the hop carries. The longest identity a product realistically resolves to is an
 * address, and RFC 5321 caps one at 254 octets; past that the id is being used as a payload, and the room
 * repeats it to every participant in every roster and stores it in each socket's attachment.
 */
export const MAX_USER_ID_LENGTH = 256;

/** Printable ASCII, no space: the permit-list every value below it survives an HTTP header round trip. */
const USER_ID = /^[!-~]+$/;

/** Raised when the caller id a consumer resolved cannot be carried as a participant identity. */
export class RealtimeIdentityRejected extends Error {
  constructor(detail: string) {
    super(detail);
  }
}

/**
 * Whether the room admits `value` as a caller id: 1 to {@link MAX_USER_ID_LENGTH} printable ASCII
 * characters (U+0021 to U+007E), no space. `Headers.set` throws above U+00FF and for NUL, CR and LF, and
 * trims a leading or trailing space so the value read back is not the one written (measured 2026-08-30,
 * undici); a permit-list of printable ASCII is inside all three without enumerating them.
 */
export function isCallerId(value: string): boolean {
  return value.length <= MAX_USER_ID_LENGTH && USER_ID.test(value);
}

/**
 * A copy of `request` carrying `userId` as its caller, whatever caller it arrived with.
 *
 * @param userId - 1 to {@link MAX_USER_ID_LENGTH} printable ASCII characters (U+0021 to U+007E). Space and
 * every other code point are refused here rather than at the platform, which throws a `TypeError` the
 * consumer's worker surfaces as a 500 where a 401 is what the product means.
 * @throws {RealtimeIdentityRejected} when `userId` is outside that set.
 */
export function stampCaller(request: Request, userId: string): Request {
  if (!isCallerId(userId)) {
    throw new RealtimeIdentityRejected(
      `A room caller id must be 1-${MAX_USER_ID_LENGTH} printable ASCII characters, no space.`,
    );
  }
  const stamped = new Request(request);
  // The stamp IS the strip: `Headers.set` drops every existing value of the name, so no inbound one survives.
  stamped.headers.set(ROOM_USER_HEADER, userId);
  return stamped;
}

/**
 * The caller the hop stamped, or null when the request reached the room carrying no id that meets the
 * contract. The room trusts its caller and `realtimeUpgrade` is the only path meant to reach it, so this
 * re-checks what that hop already guaranteed: a consumer fetching the namespace binding directly passes the
 * client's own header straight through.
 */
export function callerOf(request: Request): string | null {
  const userId = request.headers.get(ROOM_USER_HEADER);
  return userId !== null && isCallerId(userId) ? userId : null;
}
