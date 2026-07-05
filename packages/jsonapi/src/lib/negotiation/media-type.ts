/** The JSON:API media type. */
export const JSON_API_MEDIA_TYPE = 'application/vnd.api+json';

/** Media-type parameters JSON:API v1.1 permits on its media type. */
const ALLOWED_PARAMS = new Set(['ext', 'profile']);

/** A parsed media type: its base `type` (lower-cased) and the parameter names present. */
export interface ParsedMediaType {
  type: string;
  params: string[];
}

/** Parses one media-type string (e.g. `application/vnd.api+json; ext="…"`) into its type and param names. */
export function parseMediaType(value: string): ParsedMediaType {
  const [rawType, ...rest] = value.split(';');
  const type = (rawType ?? '').trim().toLowerCase();
  const params = rest
    .map((part) => part.split('=')[0]?.trim().toLowerCase())
    .filter((name): name is string => Boolean(name));
  return { type, params };
}

/** True if the media type is JSON:API but carries a parameter other than `ext`/`profile`. */
export function isJsonApiWithDisallowedParams(parsed: ParsedMediaType): boolean {
  return parsed.type === JSON_API_MEDIA_TYPE && parsed.params.some((param) => !ALLOWED_PARAMS.has(param));
}
