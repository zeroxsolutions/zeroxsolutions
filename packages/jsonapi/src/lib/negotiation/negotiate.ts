import { BASE_ERROR_CODES, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { extensionsOf, isJsonApiWithDisallowedParams, parseMediaType, type ParsedMediaType } from './media-type.js';

/** A JSON:API instance this surface can use: no parameter but ext/profile, and every ext supported. */
function isUsable(parsed: ParsedMediaType, supported: ReadonlySet<string>): boolean {
  return !isJsonApiWithDisallowedParams(parsed) && extensionsOf(parsed).every((uri) => supported.has(uri));
}

/**
 * JSON:API v1.1 content negotiation, decided from the request headers and nothing else. The standard's four
 * server rules are the whole of it:
 * - **415** where `Content-Type` is the JSON:API media type and carries a parameter other than `ext`/`profile`,
 *   or an `ext` URI outside `supportedExtensions`.
 * - **406** where `Accept` holds JSON:API instances and every one carries a parameter other than
 *   `ext`/`profile`, or an `ext` URI outside `supportedExtensions`.
 *
 * Nothing else is refused. A `Content-Type` naming another media type, or none, and an `Accept` naming no
 * JSON:API instance, are cases the standard sets no rule for, so a body in another type reaches the route,
 * whose body validation refuses what it cannot read. The rules hold whether or not the request carries a
 * body, so no runtime's idea of an empty body can change the answer.
 *
 * @param contentType - the `Content-Type` header, `undefined` where the request sent none
 * @param accept - the `Accept` header, `undefined` where the request sent none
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
  const content = contentType === undefined ? undefined : parseMediaType(contentType, { readWeight: false });
  if (content?.type === JSON_API_MEDIA_TYPE && !isUsable(content, supportedExtensions)) {
    return new JsonApiError({
      // The entry FIRST: it carries no `code` today, and the explicit one has to win the day it does.
      ...BASE_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      code: `${namespace}.unsupported_media_type`,
      // Names what the surface reads rather than what arrived: a failure body is a client-facing projection
      // too, and echoing the caller's own value teaches it nothing it did not send.
      detail: `This surface reads ${JSON_API_MEDIA_TYPE} with no parameter but a supported ext or a profile.`,
      source: { header: 'Content-Type' },
    });
  }

  const instances = (accept ?? '')
    .split(',')
    .map((member) => parseMediaType(member))
    .filter((member) => member.type === JSON_API_MEDIA_TYPE);
  if (instances.length > 0 && !instances.some((instance) => isUsable(instance, supportedExtensions))) {
    return new JsonApiError({
      ...BASE_ERROR_CODES.NOT_ACCEPTABLE,
      code: `${namespace}.not_acceptable`,
      detail: `This surface answers ${JSON_API_MEDIA_TYPE} with no parameter but a supported ext or a profile.`,
      source: { header: 'Accept' },
    });
  }

  return null;
}
