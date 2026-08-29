import { parseServerFrame } from './parse-server-frame.js';

// Asserts inbound frames parse against the shared schema and a bad frame is dropped rather than crashing the channel, against the real realtime schema.
describe('parseServerFrame', () => {
  it('parses a valid server message frame', () => {
    const frame = JSON.stringify({
      type: 'welcome',
      self: { userId: 'u1', displayName: 'User 1', sfuSessionId: 'sfu-1' },
      roster: [{ userId: 'u1', displayName: 'User 1', sfuSessionId: 'sfu-1' }],
    });

    const message = parseServerFrame(frame);

    expect(message?.type).toBe('welcome');
  });

  it('returns null for malformed JSON', () => {
    expect(parseServerFrame('{ not json')).toBeNull();
  });

  it('returns null for a non-string frame', () => {
    expect(parseServerFrame({ type: 'welcome' })).toBeNull();
    expect(parseServerFrame(null)).toBeNull();
  });

  it('returns null for a JSON frame that fails the schema', () => {
    expect(parseServerFrame(JSON.stringify({ type: 'not-a-real-message' }))).toBeNull();
  });
});
