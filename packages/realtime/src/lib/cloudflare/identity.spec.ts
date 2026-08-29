import { callerOf, MAX_USER_ID_LENGTH, RealtimeIdentityRejected, stampCaller } from './identity.js';

const stamped = (userId: string): Request => stampCaller(new Request('https://x/ws'), userId);

/** A request reaching the room with a header value the hop would never have written. */
const forged = (value: string): Request => {
  const request = new Request('https://x/ws');
  // `set` refuses what cannot be a header value at all, so a raw value only reaches the reader through this.
  request.headers.set('X-Room-User-Id', value);
  return request;
};

describe('the caller stamp', () => {
  it('carries the stamped caller to the read the room performs', () => {
    expect(callerOf(stamped('alice'))).toBe('alice');
  });

  it('overwrites an inbound caller rather than adding to it', () => {
    const request = new Request('https://x/ws', { headers: { 'X-Room-User-Id': 'victim' } });

    expect(callerOf(stampCaller(request, 'alice'))).toBe('alice');
  });

  it('writes the wire name the room reads', () => {
    expect(stamped('alice').headers.get('X-Room-User-Id')).toBe('alice');
  });

  it('reads no caller from a request that went through no hop', () => {
    expect(callerOf(new Request('https://x/ws'))).toBeNull();
  });
});

describe('the caller id contract', () => {
  it('accepts an id on each edge of the permitted set', () => {
    const edges = ['a', '!', '~', 'user-01HZY.7@example.com', 'x'.repeat(MAX_USER_ID_LENGTH)];

    expect(edges.map((userId) => callerOf(stamped(userId)))).toEqual(edges);
  });

  it('refuses an id no header value can carry, rather than throwing the platform TypeError', () => {
    // Measured 2026-08-30: `Headers.set` throws "Cannot convert argument to a ByteString" above U+00FF and
    // "is an invalid header value" for NUL, CR and LF - a 500 out of the hop where the product wants a 401.
    const rejected = [
      '',
      'x'.repeat(MAX_USER_ID_LENGTH + 1),
      'café',
      '田中',
      'a\u{1F642}b',
      'a\u0000b',
      'a\rb',
      'a\nb',
    ];

    for (const userId of rejected) {
      expect(() => stampCaller(new Request('https://x/ws'), userId)).toThrow(RealtimeIdentityRejected);
    }
  });

  it('refuses an id carrying a space, which the header would not give back unchanged', () => {
    // Measured 2026-08-30: `Headers.set(' alice')` reads back as `alice`, so the stamp and the read disagree.
    expect(() => stampCaller(new Request('https://x/ws'), ' alice')).toThrow(RealtimeIdentityRejected);
    expect(() => stampCaller(new Request('https://x/ws'), 'al ice')).toThrow(RealtimeIdentityRejected);
  });

  it('names the constraint it refused, so the wiring bug is readable from the log line', () => {
    expect(() => stampCaller(new Request('https://x/ws'), 'café')).toThrow(/1-256 printable ASCII/);
  });

  it('reads no caller from a header value outside the contract', () => {
    // The room trusts its caller, and `realtimeUpgrade` is the only path meant to reach it. A consumer that
    // fetches the binding directly hands the client's own header through, so the read applies the same bound.
    expect(callerOf(forged('x'.repeat(MAX_USER_ID_LENGTH + 1)))).toBeNull();
    expect(callerOf(forged(''))).toBeNull();
    expect(callerOf(forged('a\tb'))).toBeNull();
  });
});
