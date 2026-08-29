import { MAX_SDP_LENGTH } from './signaling.js';

/**
 * The ceiling on one signaling frame as it arrives, checked before it is parsed, and counted in UTF-16 code
 * units - the unit every `.max()` in the schemas below it counts, so the two agree about the same frame.
 * Twice the SDP ceiling, because the SDP is the only member anywhere near it and JSON escaping is what stands
 * between the two: the CRLF ending every SDP line becomes four characters, so the worst legal description -
 * one made entirely of the shortest lines the grammar allows - inflates by 7/5, and the eight track
 * descriptors a publish may also carry come to under 2 KiB. Without this the schemas' own `.max()` figures
 * bound nothing, because a key no schema declares is carried at any length as far as the parser, leaving the
 * platform's received-message limit as the real ceiling.
 */
export const MAX_FRAME_LENGTH = MAX_SDP_LENGTH * 2;

/**
 * One inbound signaling frame decoded to the JSON value a schema is handed; a frame past the ceiling or
 * holding anything but JSON returns null.
 *
 * A binary frame is decoded before it is measured, so that one frame gets one answer whichever transport
 * carried it: bytes and code units are the same count only for ASCII, and an SDP the schema accepts at its
 * own ceiling is three or four times that in UTF-8. What bounds the decode is the platform's own limit -
 * workerd closes a WebSocket with 1009 above 32 MiB of received message (Cloudflare's WebSocket runtime API
 * docs, read 2026-08-30) - which is a ceiling on an allocation, not on the parse this one guards.
 */
export function decodeFrame(raw: string | ArrayBuffer): unknown {
  const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
  if (text.length > MAX_FRAME_LENGTH) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
