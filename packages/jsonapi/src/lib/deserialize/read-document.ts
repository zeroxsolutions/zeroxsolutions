import type { CollectionDocument, Meta, PaginationLinks, ResourceDocument } from '@zeroxsolutions/response/jsonapi';
import { deserializeDocument } from './deserialize.js';

/** One resource as a client holds it - the attributes, with the resource's own `id` and `type` beside them. */
export type Resource<A> = A & { id: string; type: string };

/** A collection document with its `data` flattened; every other member keeps the name the standard gives it. */
export interface Collection<A> {
  data: Resource<A>[];
  links?: PaginationLinks;
  meta?: Meta;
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
 * Reads a collection document, flattening `data` and carrying `links` and `meta` through.
 *
 * jsona deserializes `data` alone, so the two top-level members are read here rather than from what
 * {@link deserializeDocument} returns. `meta` stays free-form: the standard puts no member in it, and a
 * count there is one surface's own convention, not a shape this package can promise.
 */
export function readCollection<A>(document: CollectionDocument<A>): Collection<A> {
  return {
    data: deserializeDocument<Resource<A>[]>(document),
    ...(document.links ? { links: document.links } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
}
