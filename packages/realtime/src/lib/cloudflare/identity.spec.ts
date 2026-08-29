import { callerOf, stampCaller } from './identity.js';

describe('the caller stamp', () => {
  it('carries the stamped caller to the read the room performs', () => {
    expect(callerOf(stampCaller(new Request('https://x/ws'), 'alice'))).toBe('alice');
  });

  it('overwrites an inbound caller rather than adding to it', () => {
    const forged = new Request('https://x/ws', { headers: { 'X-Room-User-Id': 'victim' } });

    expect(callerOf(stampCaller(forged, 'alice'))).toBe('alice');
  });

  it('writes the wire name the room reads', () => {
    expect(stampCaller(new Request('https://x/ws'), 'alice').headers.get('X-Room-User-Id')).toBe('alice');
  });

  it('reads no caller from a request that went through no hop', () => {
    expect(callerOf(new Request('https://x/ws'))).toBeNull();
  });
});
