import type { CollectionDocument, ResourceDocument } from '@zeroxsolutions/response/jsonapi';
import { deserializeDocument } from './deserialize.js';

/** One resource as a client holds it - the attributes, with the resource's own `id` and `type` beside them. */
export type Resource<A> = A & { id: string; type: string };

/** A collection as a client holds it - the flattened rows and the count the document carried. */
export interface Collection<A> {
  items: Resource<A>[];
  total: number;
}

/** The client shape of a single-resource route body, derived from the document that route declares. */
export type ResourceOf<D> = D extends { data: { attributes: infer A } } ? Resource<A> : never;

/** The client shape of a collection route body, derived from the document that route declares. */
export type CollectionOf<D> = D extends { data: readonly { attributes: infer A }[] } ? Collection<A> : never;

/** Reads a single-resource document into the model a client holds. */
export function readResource<A>(document: ResourceDocument<A>): Resource<A> {
  return deserializeDocument<Resource<A>>(document);
}

/**
 * Reads a collection document into its rows and their count.
 *
 * jsona deserializes `data` alone, so the top-level `meta` this reads is dropped by
 * {@link deserializeDocument}. `total` falls back to the page length: a document carrying no count
 * would otherwise report zero rows for a page that has some.
 */
export function readCollection<A>(document: CollectionDocument<A>): Collection<A> {
  const items = deserializeDocument<Resource<A>[]>(document);
  return { items, total: typeof document.meta?.total === 'number' ? document.meta.total : items.length };
}
