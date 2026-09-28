import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';

/** Media-type parameters JSON:API v1.1 permits on its media type. */
const ALLOWED_PARAMS = new Set(['ext', 'profile']);

/** A parsed media type: its base type (lower-cased), its parameters up to the weight, and the weight. */
export interface ParsedMediaType {
  type: string;
  params: Map<string, string>;
  /** The `q` weight, 1 where none is given. It is not a parameter of the media type (RFC 9110 12.4.2). */
  weight: number;
}

const unquote = (value: string): string => (value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value);

/** Tunes {@link parseMediaType} for which header it reads a media type off. */
export interface ParseMediaTypeOptions {
  /**
   * Whether `q` ends the media type's own parameters and starts the accept-params RFC 9110 12.4.2 defines -
   * true for an `Accept` member. A `Content-Type` carries no such split: `q` there is a parameter like any
   * other, so it is read as one rather than as a weight.
   */
  readWeight?: boolean;
}

/**
 * Parses one media type or Accept member into its type, its parameters, and its weight.
 *
 * `q` is a weight only where {@link ParseMediaTypeOptions.readWeight} says so (the default, for `Accept`);
 * everywhere else it is one parameter among the rest, so `Content-Type` keeps every one it is sent, `q`
 * included, and a wrong one there is still caught as a disallowed parameter rather than dropped unread.
 */
export function parseMediaType(value: string, options: ParseMediaTypeOptions = {}): ParsedMediaType {
  const { readWeight = true } = options;
  const [rawType, ...rest] = value.split(';');
  const params = new Map<string, string>();
  let weight = 1;
  for (const part of rest) {
    const [rawName = '', ...rawValue] = part.split('=');
    const name = rawName.trim().toLowerCase();
    if (name === '') continue;
    const text = unquote(rawValue.join('=').trim());
    if (readWeight && name === 'q') {
      weight = Number(text);
      break;
    }
    params.set(name, text);
  }
  return { type: (rawType ?? '').trim().toLowerCase(), params, weight: Number.isNaN(weight) ? 0 : weight };
}

/** The extension URIs an `ext` parameter names, which is a space-separated list. */
export function extensionsOf(parsed: ParsedMediaType): string[] {
  return (parsed.params.get('ext') ?? '').split(' ').filter(Boolean);
}

/** True if the media type is JSON:API but carries a parameter other than `ext`/`profile`. */
export function isJsonApiWithDisallowedParams(parsed: ParsedMediaType): boolean {
  return parsed.type === JSON_API_MEDIA_TYPE && [...parsed.params.keys()].some((param) => !ALLOWED_PARAMS.has(param));
}
