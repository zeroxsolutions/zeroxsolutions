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

/** Parses one media type or Accept member into its type, the parameters before `q`, and its weight. */
export function parseMediaType(value: string): ParsedMediaType {
  const [rawType, ...rest] = value.split(';');
  const params = new Map<string, string>();
  let weight = 1;
  for (const part of rest) {
    const [rawName = '', ...rawValue] = part.split('=');
    const name = rawName.trim().toLowerCase();
    if (name === '') continue;
    const text = unquote(rawValue.join('=').trim());
    if (name === 'q') {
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
