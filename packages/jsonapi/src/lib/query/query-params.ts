/**
 * Characters a member name may start or end with (spec: "globally allowed characters") - `a-z`,
 * `A-Z`, `0-9`, and any non-ASCII code point.
 */
const GLOBAL = 'a-zA-Z0-9\\u0080-\\u{10FFFF}';

/** Additionally allowed between the first and last character - hyphen, underscore and SPACE. */
const MIDDLE = '\\-_ ';

const MEMBER_NAME = new RegExp(`^[${GLOBAL}](?:[${GLOBAL}${MIDDLE}]*[${GLOBAL}])?$`, 'u');

/** A bracketed segment: `[]`, `[member]`, or `[member.member...]`. */
const SEGMENT = /\[([^\]]*)\]/gu;

/** A query parameter within a known family whose bracket structure cannot be read. */
export class MalformedQueryParam extends Error {
  constructor(
    readonly parameter: string,
    detail: string,
  ) {
    super(`The query parameter "${parameter}" is malformed: ${detail}.`);
  }
}

/** A decomposed family: a leaf value, or a branch of further segments. */
export type BracketNode = string | BracketBranch;
export interface BracketBranch {
  [segment: string]: BracketNode;
}

/** Whether a string is a legal JSON:API member name (spec: Document Member Names). */
export function isMemberName(name: string): boolean {
  return MEMBER_NAME.test(name);
}

/**
 * Whether `name` belongs to the query-parameter family based on `base` - the base name followed by
 * zero or more `[]`, `[member]` or `[member.member]` segments. Zero segments is the bare base name,
 * which is why `filter=...` is as legal as `filter[x]=...`.
 */
export function isInFamily(name: string, base: string): boolean {
  if (!name.startsWith(base)) return false;
  const rest = name.slice(base.length);
  if (rest === '') return true;

  let consumed = 0;
  SEGMENT.lastIndex = 0;
  for (let match = SEGMENT.exec(rest); match; match = SEGMENT.exec(rest)) {
    if (match.index !== consumed) return false;
    const inner = match[1] ?? '';
    if (inner !== '' && !inner.split('.').every(isMemberName)) return false;
    consumed = SEGMENT.lastIndex;
  }
  return consumed === rest.length;
}

/**
 * Whether a custom family's base name is one the spec permits: a legal member name that also carries
 * at least one non `a-z` character, which is what keeps it from colliding with a name the spec may
 * define later.
 */
export function isCustomFamilyBase(base: string): boolean {
  return isMemberName(base) && /[^a-z]/u.test(base);
}

/**
 * Decomposes every parameter of one family into nested segments.
 *
 * The platform hands over a flat map - Hono's `c.req.query()` and `hc`'s `$get({ query })` alike -
 * so `filter[a][condition][path]` arrives as one opaque key and nothing decomposes it. A dotted
 * segment stays one key: `filter[a.b]` names a relationship path, which the permit-list refuses.
 *
 * @param raw - the flat query-string map
 * @param base - the family's base name (`filter`, `page`, `fields`)
 * @throws {@link MalformedQueryParam} on an empty segment, or a key used as both a value and a branch
 */
export function parseBracketFamily(
  raw: Record<string, string | undefined>,
  base: string,
): BracketBranch {
  const root: BracketBranch = {};

  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined || !isInFamily(name, base)) continue;
    const segments = [...name.slice(base.length).matchAll(SEGMENT)].map((match) => match[1] ?? '');
    // The bare base name is in its own family but addresses nothing within it.
    if (segments.length === 0) continue;
    if (segments.some((segment) => segment === '')) {
      throw new MalformedQueryParam(name, 'a bracketed segment names nothing');
    }

    let branch = root;
    for (const segment of segments.slice(0, -1)) {
      const existing = branch[segment];
      if (typeof existing === 'string') {
        throw new MalformedQueryParam(name, `"${segment}" is already a value`);
      }
      branch = existing ?? (branch[segment] = {});
    }

    const leaf = segments[segments.length - 1] as string;
    const occupied = branch[leaf];
    if (occupied !== undefined) {
      throw new MalformedQueryParam(
        name,
        typeof occupied === 'string' ? `"${leaf}" is set twice` : `"${leaf}" is already a branch`,
      );
    }
    branch[leaf] = value;
  }

  return root;
}

/** The families this specification defines, so a server knows how to process them. */
const SPEC_FAMILIES = ['filter', 'page'] as const;

/** The parameters this specification defines by name rather than as a family. */
const SPEC_NAMES = ['sort', 'include'] as const;

/**
 * Names every query parameter the request carries that this server cannot process - a spec-defined
 * name it does not recognise, a malformed `fields[...]`, or anything outside the declared custom
 * families.
 *
 * The spec is unambiguous that this is a `400` rather than something to ignore: an ignored parameter
 * silently gives the client a different result from the one it asked for, and a typo in `filter`
 * reads as "no filter" - every row rather than none.
 *
 * @param names - the request's query-parameter names
 * @param customFamilies - base names this endpoint additionally accepts
 */
export function unprocessableQueryParams(
  names: Iterable<string>,
  customFamilies: readonly string[] = [],
): string[] {
  const rejected: string[] = [];
  for (const name of names) {
    if ((SPEC_NAMES as readonly string[]).includes(name)) continue;
    if (SPEC_FAMILIES.some((base) => isInFamily(name, base))) continue;
    if (isInFamily(name, 'fields') && name !== 'fields') continue;
    if (customFamilies.some((base) => isCustomFamilyBase(base) && isInFamily(name, base))) continue;
    rejected.push(name);
  }
  return rejected;
}
