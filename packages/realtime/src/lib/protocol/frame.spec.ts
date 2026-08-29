import { decodeFrame, MAX_FRAME_LENGTH } from './frame.js';
import { clientMessageSchema } from './signaling.js';

const encode = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

/**
 * The worst frame the schemas accept: an SDP on its ceiling made entirely of the shortest lines the SDP
 * grammar allows, which is the shape JSON escaping inflates most (five characters become seven), plus a full
 * complement of track descriptors on each of their own ceilings.
 */
const worstLegalFrame = (): string =>
  JSON.stringify({
    type: 'publish',
    sdp: 'v=0\r\n'.repeat(13107),
    tracks: Array.from({ length: 8 }, () => ({
      mid: 'x'.repeat(16),
      trackName: 'x'.repeat(128),
      kind: 'video',
    })),
  });

describe('decodeFrame', () => {
  it('parses a frame within the ceiling', () => {
    expect(decodeFrame('{"type":"join"}')).toEqual({ type: 'join' });
  });

  it('parses a frame delivered as bytes', () => {
    expect(decodeFrame(encode('{"type":"join"}'))).toEqual({ type: 'join' });
  });

  it('returns null for text that is not JSON', () => {
    expect(decodeFrame('not json')).toBeNull();
  });

  it('refuses a frame past the ceiling without parsing it', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const padded = JSON.stringify({ type: 'subscribe', track: { sfuSessionId: 's', trackName: 'x'.repeat(200_000) } });

    expect(decodeFrame(padded)).toBeNull();
    // The bound belongs on the frame, not only on its declared members: a key no schema declares carries any
    // length at all, so without this the real ceiling is the platform's own received-message limit.
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it('refuses a frame past the ceiling delivered as bytes', () => {
    // Well-formed JSON, so only the ceiling can be what refuses it.
    const padded = JSON.stringify({ type: 'renegotiate', sdp: 'x'.repeat(MAX_FRAME_LENGTH) });

    expect(decodeFrame(encode(padded))).toBeNull();
  });

  it('admits the worst frame the schemas accept, so the ceiling refuses no legal caller', () => {
    const frame = worstLegalFrame();

    expect(frame.length).toBeLessThanOrEqual(MAX_FRAME_LENGTH);
    expect(clientMessageSchema.safeParse(decodeFrame(frame)).success).toBe(true);
  });
});
