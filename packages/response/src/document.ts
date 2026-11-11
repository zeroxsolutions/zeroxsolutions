import { z } from 'zod';
import type { ZodObject, ZodType } from 'zod';
import {
  jsonApiObjectSchema,
  metaSchema,
  paginationLinksSchema,
  resourceLinksSchema,
  topLevelLinksSchema,
  type JsonApiObject,
  type Meta,
  type PaginationLinks,
  type RelationshipLinks,
  type ResourceIdentifier,
  type ResourceLinks,
  type TopLevelLinks,
} from './primitives.js';
import { relationshipsSchema, reachableResources, type RelatedResource, type RelationshipDef } from './relationship.js';

/** One relationship as a document carries it - the linkage, plus its own links and meta. */
export interface Relationship {
  data?: ResourceIdentifier | ResourceIdentifier[] | null;
  links?: RelationshipLinks;
  meta?: Meta;
}

/** A resource object's `meta`: required and typed where its resource declared one, else the standard's free-form one. */
type ResourceObjectMeta<O> = [O] extends [never] ? { meta?: Meta } : { meta: O };

/**
 * A resource object, with `attributes` carrying the declared attribute type, `id` the declared id type,
 * `relationships` each declared relationship's linkage, and `meta` the meta its resource declared (`O`, `never` where
 * it declared none).
 */
export type ResourceObject<A, I extends string = string, L = Record<string, Relationship>, O = never> = {
  type: string;
  id: I;
  // Required here though {@link resourceObjectSchema} parses it absent: every document THIS house
  // serializes carries it, and an absent `attributes` is only for a document read off another server.
  attributes: A;
  relationships?: L;
  links?: ResourceLinks;
} & ResourceObjectMeta<O>;

/**
 * A single-resource document. `included` holds other resource types, so its attributes stay unknown; each object is
 * parsed against its own type's declared id.
 */
// An intersection, not an interface: tsc relates two instantiations of an interface by the variance it measured for
// `O`, which reads a declared meta against the undeclared `never` and refuses this document where a
// `ResourceDocument<A>` is asked for.
export type ResourceDocument<A, I extends string = string, L = Record<string, Relationship>, O = never> = {
  data: ResourceObject<A, I, L, O>;
} & {
  included?: ResourceObject<unknown>[];
  links?: TopLevelLinks;
  meta?: Meta;
  jsonapi?: JsonApiObject;
};

/**
 * One top-level member of a collection document. A route that declared it sends it every time, so it is
 * required and typed; one that did not keeps the standard's optional, free-form member.
 */
type CollectionMember<K extends 'links' | 'meta', Declared, Loose> = [Declared] extends [never]
  ? { [P in K]?: Loose }
  : { [P in K]: Declared };

/**
 * A collection document - the same members with `data` an array and paginated `links`.
 *
 * `M` and `L` are the `meta` and `links` a route declared, `never` where it declared none; `O` is the `meta` each
 * resource object carries, `never` where its resource declared none.
 */
export type CollectionDocument<
  A,
  M = never,
  L = never,
  I extends string = string,
  R = Record<string, Relationship>,
  O = never,
> = {
  data: ResourceObject<A, I, R, O>[];
  included?: ResourceObject<unknown>[];
  jsonapi?: JsonApiObject;
} & CollectionMember<'links', L, PaginationLinks> &
  CollectionMember<'meta', M, Meta>;

/**
 * The collection document `serializeMany` answers for `extras`: each member it was handed is present and
 * typed as handed, which is what a route's declared members are checked against.
 *
 * Tuple-wrapped so it does not distribute: extras that carry `meta` on one branch of a union and not the
 * other may send none, and must not type it as present.
 */
export type CollectionDocumentFor<
  A,
  X,
  I extends string = string,
  R = Record<string, Relationship>,
  O = never,
> = CollectionDocument<
  A,
  [X] extends [{ meta: infer M }] ? M : never,
  [X] extends [{ links: infer L }] ? L : never,
  I,
  R,
  O
>;

/**
 * Wraps `attributes` into a resource object - `{ type, id, attributes?, relationships?, links?, meta? }`.
 *
 * `attributes` parses as absent here, unlike {@link ResourceObject}'s own required member: this schema
 * also validates a document read off another server, which may publish a resource with none.
 *
 * @param meta - the `meta` every object of this type carries, required as declared; omitted, it is the standard's
 *   optional, free-form member
 */
export function resourceObjectSchema<C>(
  type: string,
  attributes: ZodObject,
  relationships: Readonly<Record<string, RelationshipDef<C>>> = {},
  id: ZodType<string, string> = z.string(),
  meta?: ZodType,
): ZodType {
  const linkage = relationshipsSchema(relationships);
  return z.object({
    type: z.literal(type),
    id,
    attributes: attributes.optional(),
    ...(linkage ? { relationships: linkage.optional() } : {}),
    links: resourceLinksSchema.optional(),
    meta: meta ?? metaSchema.optional(),
  });
}

/**
 * The `included` member: every resource reachable from `root`, as a union over their resource objects.
 *
 * A one-resource graph has no union to build, so its `included` is that resource's own array - a
 * self-referential include (`?include=parent`) is the case that reaches it.
 */
function includedSchema<C>(root: RelatedResource<C>): ZodType {
  const reachable = reachableResources(root);
  const [only] = reachable;
  return reachable.length === 1
    ? z.array(only?.resourceObject ?? z.never())
    : z.array(z.union(reachable.map((resource) => resource.resourceObject)));
}

/**
 * The document for a SINGLE resource - `{ data, included?, links?, meta?, jsonapi? }`.
 *
 * `A` is asserted rather than inferred: the schema is assembled from a relationship graph reached
 * through thunks, so nothing static carries the attribute type, and a client typing a route off this
 * schema would otherwise read every member as `unknown`.
 *
 * Strict at the top level: the standard forbids any top-level member beyond these (extension members
 * aside), which is what refuses a `data` document that also carries `errors`.
 */
export function resourceDocumentSchema<
  A = unknown,
  C = unknown,
  I extends string = string,
  L = Record<string, Relationship>,
>(root: RelatedResource<C>): ZodType<ResourceDocument<A, I, L>> {
  return z.strictObject({
    data: root.resourceObject,
    included: includedSchema(root).optional(),
    links: topLevelLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  }) as unknown as ZodType<ResourceDocument<A, I, L>>;
}

/**
 * The document for a COLLECTION - the same members, with `data` an array and paginated `links`.
 *
 * A member in `members` replaces the standard's optional one, so the route that declared it publishes it
 * as required. Strict at the top level for the same reason as {@link resourceDocumentSchema}.
 */
export function collectionDocumentSchema<
  A = unknown,
  C = unknown,
  M = never,
  L = never,
  I extends string = string,
  R = Record<string, Relationship>,
>(
  root: RelatedResource<C>,
  members: { meta?: ZodType; links?: ZodType } = {},
): ZodType<CollectionDocument<A, M, L, I, R>> {
  return z.strictObject({
    data: z.array(root.resourceObject),
    included: includedSchema(root).optional(),
    links: members.links ?? paginationLinksSchema.optional(),
    meta: members.meta ?? metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  }) as unknown as ZodType<CollectionDocument<A, M, L, I, R>>;
}
