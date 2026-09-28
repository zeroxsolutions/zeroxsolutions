import { BASE_ERROR_CODES, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { extensionsOf, isJsonApiWithDisallowedParams, parseMediaType, type ParsedMediaType } from './media-type.js';

/** The ranges an `Accept` member may name and still be satisfied by the one type a JSON:API surface answers in. */
const WILDCARD_RANGES: ReadonlySet<string> = new Set(['application/*', '*/*']);

/** A JSON:API instance this surface can answer: weighted above zero, no parameter but ext/profile, every ext supported. */
function isServable(parsed: ParsedMediaType, supported: ReadonlySet<string>): boolean {
  return (
    parsed.type === JSON_API_MEDIA_TYPE &&
    parsed.weight > 0 &&
    !isJsonApiWithDisallowedParams(parsed) &&
    extensionsOf(parsed).every((uri) => supported.has(uri))
  );
}

/**
 * Whether an Accept header names something this surface answers in. Where it names the JSON:API media type at
 * all, only those instances decide: the standard answers 406 when every one is modified, and a wildcard beside
 * them does not change that. Otherwise a wildcard weighted above zero is enough.
 */
function isAcceptable(accept: string, supported: ReadonlySet<string>): boolean {
  const members = accept.split(',').map((member) => parseMediaType(member));
  const jsonApi = members.filter((member) => member.type === JSON_API_MEDIA_TYPE);
  if (jsonApi.length > 0) return jsonApi.some((member) => isServable(member, supported));
  return members.some((member) => WILDCARD_RANGES.has(member.type) && member.weight > 0);
}

/**
 * Framework-neutral JSON:API v1.1 content-negotiation decision computed from request headers:
 * - **415** unless `Content-Type` is exactly the JSON:API media type, carrying no parameter other than
 *   `ext`/`profile` and no `ext` URI outside `supportedExtensions`. An empty `Content-Type` means a body sent
 *   without one, and is refused the same way: a wildcard never stands in for the one type this surface reads.
 * - **406** unless some `Accept` member names that same servable JSON:API media type, or, where none does, a
 *   wildcard range weighted above zero. An extension outside `supportedExtensions` makes a JSON:API instance
 *   unservable, which is a 415 in `Content-Type` and drops that instance from `Accept`. A `q` of 0 refuses
 *   that member the same way a disallowed parameter does.
 *
 * An EMPTY `Accept` is refused, deliberately: RFC 9110 12.5.1 gives an ABSENT header any media type, and an
 * empty field-value is a zero-member list rather than an absent header, so nothing in it names a range this
 * surface can answer.
 *
 * @param contentType - `undefined` where the request carries no content: RFC 9110 gives a GET payload no
 * defined semantics, so reading it there would make every 415 on a read route a false one. `''` means a body
 * sent with no `Content-Type` header.
 * @param namespace - the vocabulary this surface's own codes carry, so a refusal reads as one of them
 * @param supportedExtensions - the extension URIs this surface answers `ext` requests for; empty by default
 * @returns the {@link JsonApiError} to reject with, or `null` when negotiation passes
 */
export function negotiateJsonApi(
  contentType: string | undefined,
  accept: string | undefined,
  namespace: string,
  supportedExtensions: ReadonlySet<string> = new Set(),
): JsonApiError | null {
  if (contentType !== undefined && !isServable(parseMediaType(contentType, { readWeight: false }), supportedExtensions)) {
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

  if (accept !== undefined && !isAcceptable(accept, supportedExtensions)) {
    return new JsonApiError({
      ...BASE_ERROR_CODES.NOT_ACCEPTABLE,
      code: `${namespace}.not_acceptable`,
      detail: `This surface answers ${JSON_API_MEDIA_TYPE}.`,
      source: { header: 'Accept' },
    });
  }

  return null;
}
