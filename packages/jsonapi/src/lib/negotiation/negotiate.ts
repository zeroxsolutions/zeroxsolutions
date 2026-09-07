import { BASE_ERROR_CODES, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { isJsonApiWithDisallowedParams, parseMediaType, type ParsedMediaType } from './media-type.js';

/** The ranges an `Accept` member may name and still be satisfied by the one type a JSON:API surface answers in. */
const WILDCARD_RANGES: ReadonlySet<string> = new Set(['application/*', '*/*']);

/** True if this `Accept` member names a range the surface can answer: a wildcard, or clean JSON:API. */
function isAcceptable(parsed: ParsedMediaType): boolean {
  if (WILDCARD_RANGES.has(parsed.type)) return true;
  return parsed.type === JSON_API_MEDIA_TYPE && !isJsonApiWithDisallowedParams(parsed);
}

/**
 * Framework-neutral JSON:API v1.1 content-negotiation decision computed from request headers:
 * - **415** unless `Content-Type` is the JSON:API media type carrying no parameter other than `ext`/`profile`;
 * - **406** unless some `Accept` member names a wildcard range or that same clean JSON:API media type.
 *
 * An EMPTY `Accept` is refused, deliberately: RFC 9110 12.5.1 gives an ABSENT header any media type, and an
 * empty field-value is a zero-member list rather than an absent header, so nothing in it names a range this
 * surface can answer. A weight goes unread, so a wildcard weighted to zero - a client stating that nothing at
 * all is acceptable - is let through; every other unsatisfiable header is caught by the range alone.
 *
 * @param contentType - `undefined` where the request carries no content: RFC 9110 gives a GET payload no
 * defined semantics, so reading it there would make every 415 on a read route a false one
 * @param namespace - the vocabulary this surface's own codes carry, so a refusal reads as one of them
 * @returns the {@link JsonApiError} to reject with, or `null` when negotiation passes
 */
export function negotiateJsonApi(
  contentType: string | undefined,
  accept: string | undefined,
  namespace: string,
): JsonApiError | null {
  if (contentType !== undefined && !isAcceptable(parseMediaType(contentType))) {
    return new JsonApiError({
      // The entry FIRST: it carries no `code` today, and the explicit one has to win the day it does.
      ...BASE_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      code: `${namespace}.unsupported_media_type`,
      // Names what the surface reads rather than what arrived: a failure body is a client-facing projection
      // too, and echoing the caller's own value teaches it nothing it did not send.
      detail: `This surface reads ${JSON_API_MEDIA_TYPE}.`,
      source: { header: 'Content-Type' },
    });
  }

  if (accept !== undefined && !accept.split(',').map(parseMediaType).some(isAcceptable)) {
    return new JsonApiError({
      ...BASE_ERROR_CODES.NOT_ACCEPTABLE,
      code: `${namespace}.not_acceptable`,
      detail: `This surface answers ${JSON_API_MEDIA_TYPE}.`,
      source: { header: 'Accept' },
    });
  }

  return null;
}
