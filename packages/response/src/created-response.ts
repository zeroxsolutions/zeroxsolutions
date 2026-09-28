import type { Link } from './primitives.js';

/** Where a link points, whichever of the standard's forms it takes. */
const hrefOf = (link: Link | undefined): string | undefined =>
  link === null || link === undefined ? undefined : typeof link === 'string' ? link : link.href;

/**
 * The arguments of a 201 that created `document`'s resource: the document, the status, and the `Location` the standard
 * asks a 201 to carry. Spread into `c.json(...)`.
 *
 * `type` and `id` sit in the bound alongside `links`, both of which every `ResourceObject` carries: a document
 * whose resource has no `links` at all would otherwise share no property with a bound of `links` alone, which
 * is a "weak type" TypeScript refuses to accept a value for - and a resource with no self link is the common case.
 *
 * @throws Error when the resource's `self` link names another location, since the standard requires the two to match
 */
export function createdResponse<D extends { data: { type: string; id: string; links?: { self?: Link } } }>(
  document: D,
  location: string,
): readonly [D, 201, { Location: string }] {
  const self = hrefOf(document.data.links?.self);
  if (self !== undefined && self !== location) {
    throw new Error(`The created resource's self link "${self}" differs from its Location "${location}".`);
  }
  return [document, 201, { Location: location }] as const;
}
