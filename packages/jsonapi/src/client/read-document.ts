import type { CollectionDocument, Meta, PaginationLinks, ResourceDocument } from '@zeroxsolutions/response';
import { deserializeDocument } from './deserialize.js';

/**
 * One resource as a client holds it - the attributes, with the resource's own `id` and `type` beside them, and the
 * `meta` its route declares (`M`), present exactly where the route declares one.
 */
export type Resource<A, M = never> = A & { id: string; type: string } & ([M] extends [never] ? unknown : { meta: M });

/** A collection document with its `data` flattened; every other member keeps the name the standard gives it. */
export interface Collection<A, M = never> {
  data: Resource<A, M>[];
  links?: PaginationLinks;
  meta?: Meta;
}

/** The `meta` a resource object's route declared: a required member, where the standard's own one is optional. */
type DeclaredMeta<O> = O extends { meta: infer M } ? M : never;

/** The client shape of a single-resource route body, derived from the document that route declares. */
export type ResourceOf<D> = D extends { data: infer O extends { attributes: unknown } }
  ? Resource<O['attributes'], DeclaredMeta<O>>
  : never;

/** The client shape of a collection route body, derived from the document that route declares. */
export type CollectionOf<D> = D extends { data: readonly (infer O extends { attributes: unknown })[] }
  ? Collection<O['attributes'], DeclaredMeta<O>>
  : never;

/** Reads a single-resource document into the model a client holds, typed off the document the route declares. */
export function readResource<D extends ResourceDocument<unknown>>(document: D): ResourceOf<D> {
  return deserializeDocument<ResourceOf<D>>(document);
}

/**
 * Reads a collection document, flattening `data` and carrying `links` and `meta` through.
 *
 * jsona deserializes `data` alone, so the two top-level members are read here rather than from what
 * {@link deserializeDocument} returns. `meta` stays free-form: the standard puts no member in it, and a
 * count there is one surface's own convention, not a shape this package can promise.
 */
export function readCollection<D extends CollectionDocument<unknown>>(document: D): CollectionOf<D> {
  const read: Collection<unknown> = {
    data: deserializeDocument<Resource<unknown>[]>(document),
    ...(document.links ? { links: document.links } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
  // `CollectionOf<D>` is that same object, typed off the document's own attributes and meta.
  return read as CollectionOf<D>;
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
  return includedOf<M>(related, type);
}

/**
 * The related models an `include` resolved onto `name`, a to-many relationship, in the order the
 * relationship lists them. A member the document named but did not include, and a member of another
 * `type`, is left out.
 *
 * Each member is judged as {@link readRelated} judges a to-one, so a related resource that declares no
 * attributes of its own is left out with the linkage it cannot be told from. A to-one relationship, and a
 * `model` that is no object or holds nothing under `name`, answer no members.
 */
export function readRelatedList<M extends { id: string; type: string }>(
  model: unknown,
  name: string,
  type: string,
): M[] {
  const related = (model as Record<string, unknown> | null | undefined)?.[name];
  if (!Array.isArray(related)) return [];
  return related.flatMap((member: unknown) => {
    const included = includedOf<M>(member, type);
    return included === null ? [] : [included];
  });
}

/** `related` as a model of `type` an include resolved, or null where it is linkage alone or anything else. */
function includedOf<M extends { id: string; type: string }>(related: unknown, type: string): M | null {
  if (related === null || typeof related !== 'object') return null;
  const candidate = related as Record<string, unknown>;
  if (candidate['type'] !== type) return null;
  return Object.keys(candidate).some((key) => key !== 'type' && key !== 'id') ? (candidate as M) : null;
}
