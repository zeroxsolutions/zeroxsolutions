import type { PaginationLinks } from '../document/links.js';
import type { ResourceSerializer } from './create-serializer.js';
import { withJsonApiVersion } from './jsonapi-version.js';

/** Request-derived top-level members merged into a collection document. */
export interface CollectionExtras {
  /** Pagination navigation (`self`/`first`/`prev`/`next`/`last`). */
  links?: PaginationLinks;
  /** Top-level meta, e.g. `{ total }`. */
  meta?: Record<string, unknown>;
}

/**
 * Serializes a list of rows into a collection JSON:API document, merging pagination `links` and `meta`.
 *
 * @param serializer - a serializer from {@link createSerializer}
 * @param items - the rows to serialize
 * @param extras - request-derived pagination links and meta (e.g. `{ total }`)
 */
export async function serializeCollection(
  serializer: ResourceSerializer,
  items: Record<string, unknown>[],
  extras: CollectionExtras = {},
): Promise<Record<string, unknown>> {
  const doc = withJsonApiVersion((await serializer.serialize(items)) as Record<string, unknown>);
  return {
    ...doc,
    ...(extras.links ? { links: extras.links } : {}),
    ...(extras.meta ? { meta: extras.meta } : {}),
  };
}
