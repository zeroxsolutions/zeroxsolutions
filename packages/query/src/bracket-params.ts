import { MalformedQueryParam } from './query-error.js';
/** Characters a member name may start or end with, per the standard's "globally allowed characters". */
const GLOBAL = 'a-zA-Z0-9\\u0080-\\u{10FFFF}';

/** Additionally allowed between the first and last character - hyphen, underscore and SPACE. */
const MIDDLE = '\\-_ ';

const MEMBER_NAME = new RegExp(`^[${GLOBAL}](?:[${GLOBAL}${MIDDLE}]*[${GLOBAL}])?$`, 'u');

/** A bracketed segment: `[]`, `[member]`, or `[member.member...]`. */
const SEGMENT = /\[([^\]]*)\]/gu;

/** A decomposed family: a leaf value, or a branch of further segments. */
export type BracketNode = string | BracketBranch;
export interface BracketBranch {
  [segment: string]: BracketNode;
}

/**
 * Whether a string is a legal JSON:API member name (spec: Document Member Names).
 *
 * Copied rather than imported at `packages/response/src/member-name.ts`'s own `isMemberName`: neither
 * package may depend on the other, so each side of that boundary keeps its own copy of the one rule
 * instead.
 */
export function isMemberName(name: string): boolean {
  return MEMBER_NAME.test(name);
}

/**
 * Whether `name` belongs to the `base` family - the base name plus zero or more `[]`, `[member]` or `[member.member]`
 * segments. Zero segments is legal, which is why a bare `filter=...` is in the family as much as `filter[x]=...`.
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
 * Decomposes every parameter of one family into nested segments.
 *
 * The platform hands over a flat map - Hono's `c.req.query()` and `hc`'s `$get({ query })` alike - so
 * `filter[a][condition][path]` arrives as one opaque key that nothing else decomposes. A dotted segment stays one key:
 * `filter[a.b]` names a relationship path, which the permit-list then refuses.
 *
 * @throws {@link MalformedQueryParam} on an empty segment, or a key used as both a value and a branch
 */
export function parseBracketFamily(raw: Record<string, string | undefined>, base: string): BracketBranch {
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

/** The parameters this standard defines by name rather than as a family - no segments follow. */
const SPEC_NAMES = ['sort', 'include'] as const;

/** The one family this standard leaves the server to define, a base name that takes bracketed segments. */
const FILTER_FAMILY = 'filter';

/** The page members this package's strategy reads, which are the only ones in the `page` family it can process. */
const PAGE_NAMES = ['page[offset]', 'page[limit]'] as const;

/** A fieldset names one type, and nothing nests inside it. */
const FIELDS_KEY = /^fields\[([^[\]]+)\]$/u;

/**
 * Names every query parameter the request carries that this server cannot process - a spec-defined name it does not
 * recognise, a `page` member this strategy does not read, a malformed `fields[...]`, or anything the standard does
 * not define.
 *
 * The standard makes this a `400` rather than something to ignore: an ignored parameter silently answers a different
 * question from the one asked, and a typo in `filter` reads as "no filter" - every row rather than none. A bare
 * `filter` and every `page` member other than `page[offset]` and `page[limit]` are refused the same way: the
 * standard leaves both to the server, and this one only reads those two.
 *
 * It also permits a custom family whose base name carries a non `a-z` character; this package accepts none, and no
 * declaration would add one.
 */
export function unprocessableQueryParams(names: Iterable<string>): string[] {
  const rejected: string[] = [];
  for (const name of names) {
    if ((SPEC_NAMES as readonly string[]).includes(name)) continue;
    if ((PAGE_NAMES as readonly string[]).includes(name)) continue;
    if (name !== FILTER_FAMILY && isInFamily(name, FILTER_FAMILY)) continue;
    const type = FIELDS_KEY.exec(name)?.[1];
    if (type !== undefined && isMemberName(type)) continue;
    rejected.push(name);
  }
  return rejected;
}

export { MalformedQueryParam };
