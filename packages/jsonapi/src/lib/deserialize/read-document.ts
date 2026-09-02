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

/**
 * The related model an `include` resolved onto `name`, or null where the document carried none.
 *
 * A resource's declared attributes cannot name it: the standard puts a related resource in `included`
 * and leaves `relationships.<name>` carrying linkage alone, so what an include resolved to is reachable
 * at runtime and never from the type a route publishes. The caller therefore names the `type` it expects
 * and gets null for anything else.
 *
 * A relationship the document declared but did NOT include deserializes to that linkage - `{ type, id }`
 * and nothing more - which is answered null rather than handed back as a model missing every attribute.
 * A related resource that declares no attributes of its own is indistinguishable from it.
 */
export function readRelated<M extends { id: string; type: string }>(
  model: unknown,
  name: string,
  type: string,
): M | null {
  const related = (model as Record<string, unknown> | null | undefined)?.[name];
  if (related === null || typeof related !== 'object') return null;
  const candidate = related as Record<string, unknown>;
  if (candidate['type'] !== type) return null;
  return Object.keys(candidate).some((key) => key !== 'type' && key !== 'id') ? (candidate as M) : null;
}
