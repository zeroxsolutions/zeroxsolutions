import { MAX_SDP_LENGTH } from './signaling.js';

/**
 * The ceiling on one signaling frame as it arrives, checked before it is parsed. Twice the SDP ceiling,
 * because the SDP is the only member anywhere near it and JSON escaping is what stands between the two: the
 * CRLF ending every SDP line becomes four characters, so the worst legal description - one made entirely of
 * the shortest lines the grammar allows - inflates by 7/5, and the eight track descriptors a publish may also
 * carry come to under 2 KiB. Without this the schemas' own `.max()` figures bound nothing, because a key no
 * schema declares is carried at any length as far as the parser, leaving the platform's received-message
 * limit as the real ceiling.
 */
export const MAX_FRAME_LENGTH = MAX_SDP_LENGTH * 2;

/** One inbound signaling frame decoded to the JSON value a schema is handed; a frame past the ceiling or holding anything but JSON returns null. */
export function decodeFrame(raw: string | ArrayBuffer): unknown {
  if (typeof raw === 'string' ? raw.length > MAX_FRAME_LENGTH : raw.byteLength > MAX_FRAME_LENGTH) {
    return null;
  }
  const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
