import type { PaginationLinks } from '../document/links.js';
import type { ResourceSerializer } from './create-serializer.js';
import { withJsonApiVersion } from './jsonapi-version.js';

/** Request-derived top-level members merged into a collection document. */
export interface CollectionExtras {
  links?: PaginationLinks;
  /** The document's top-level `meta`. */
  meta?: Record<string, unknown>;
}

/** Serializes a list of rows into a collection JSON:API document, merging in the pagination `links` and `meta`. */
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
