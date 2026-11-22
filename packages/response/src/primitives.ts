import { z } from 'zod';

/** The free-form JSON:API `meta` member - any JSON object. */
export const metaSchema = z.record(z.string(), z.unknown());
/** A free-form `meta` member - inferred from {@link metaSchema}. */
export type Meta = z.infer<typeof metaSchema>;

/** Everything a link object may say about its target except where it points and what describes it. */
const linkTarget = {
  /** The link's relation type - a registered or extension relation, per RFC 8288. */
  rel: z.string().optional(),
  title: z.string().optional(),
  /** The media type of the target. */
  type: z.string().optional(),
  hreflang: z.union([z.string(), z.array(z.string())]).optional(),
  meta: metaSchema.optional(),
};

/**
 * The description document a link points at - a link itself, minus a `describedby` of its own.
 *
 * The standard nests these without limit, which a schema can only express through `z.lazy`. A lazy member renders as a
 * `$defs` ref that the OpenAPI document has nowhere to resolve, and the gateway serving it answers 500
 * (@hono/zod-openapi@1.4.0) - so the cycle stops at one level, which is every document anyone writes.
 */
const describedbySchema = z.union([z.string(), z.object({ href: z.string(), ...linkTarget }), z.null()]);

/**
 * A JSON:API link - a URI-reference, a link object, or `null` where the link does not exist.
 *
 * Published as the component `Link`. Inlined, it was 87% of the schema nodes in a gateway's OpenAPI document, and
 * building that document took seconds.
 */
export const linkSchema = z
  .union([
    z.string(),
    z.object({ href: z.string(), describedby: describedbySchema.optional(), ...linkTarget }),
    z.null(),
  ])
  .meta({ id: 'Link' });
/** A JSON:API link value - inferred from {@link linkSchema}. */
export type Link = z.infer<typeof linkSchema>;

/** The `self`/`related` pair a resource object and a relationship both carry. */
export const resourceLinksSchema = z.object({
  self: linkSchema.optional(),
  related: linkSchema.optional(),
});
/** A resource object's links - inferred from {@link resourceLinksSchema}. */
export type ResourceLinks = z.infer<typeof resourceLinksSchema>;

/** A document's own top-level `self`/`related`, plus the description of the document itself. */
export const topLevelLinksSchema = resourceLinksSchema.extend({ describedby: linkSchema.optional() });
/** A single-resource document's top-level links - inferred from {@link topLevelLinksSchema}. */
export type TopLevelLinks = z.infer<typeof topLevelLinksSchema>;

/** Collection pagination links, plus the description of the document itself. */
export const paginationLinksSchema = z.object({
  self: linkSchema.optional(),
  first: linkSchema.optional(),
  prev: linkSchema.optional(),
  next: linkSchema.optional(),
  last: linkSchema.optional(),
  describedby: linkSchema.optional(),
});
/** Collection pagination links - inferred from {@link paginationLinksSchema}. */
export type PaginationLinks = z.infer<typeof paginationLinksSchema>;

/**
 * The `meta` of a collection that counts its rows: `total` is how many match the read, across every page.
 *
 * This is house vocabulary, not the cursor-pagination profile's `meta.page.total`. That profile
 * describes cursor paging, and this house pages by `page[offset]` and `page[limit]`.
 */
export const countedCollectionMetaSchema = z.object({ total: z.number().int().nonnegative() });

/**
 * The `meta` of a counted page sent with no links: the total, and the window the read served, its clamped limit
 * included. A read whose criteria came in the request body answers this, and its client sends the next offset back
 * in its next body.
 */
export const pagedCollectionMetaSchema = countedCollectionMetaSchema.extend({
  page: z.object({ offset: z.number().int().nonnegative(), limit: z.number().int().nonnegative() }),
});
/** A counted page's meta with its window - inferred from {@link pagedCollectionMetaSchema}. */
export type PagedCollectionMeta = z.output<typeof pagedCollectionMetaSchema>;

/**
 * The links an offset-paged collection always carries. `first` and `last` always exist under offset
 * paging, so they are strings; `prev` and `next` are null where there is no such page.
 */
export const offsetPaginationLinksSchema = z.object({
  self: z.string(),
  first: z.string(),
  last: z.string(),
  prev: z.string().nullable(),
  next: z.string().nullable(),
});

/** A relationship's links: its own `self`/`related`, and the pages of a to-many linkage. */
export const relationshipLinksSchema = resourceLinksSchema.extend({
  first: linkSchema.optional(),
  last: linkSchema.optional(),
  prev: linkSchema.optional(),
  next: linkSchema.optional(),
});
/** A relationship's links - inferred from {@link relationshipLinksSchema}. */
export type RelationshipLinks = z.infer<typeof relationshipLinksSchema>;

/** A resource identifier object - the `{ type, id }` linkage that points at another resource. */
export const resourceIdentifierSchema = z.object({ type: z.string(), id: z.string() });
/** A type-and-id resource identifier - inferred from {@link resourceIdentifierSchema}. */
export type ResourceIdentifier = z.infer<typeof resourceIdentifierSchema>;

/** The top-level `jsonapi` member: the version this document is written to, the extensions and profiles it applies. */
export const jsonApiObjectSchema = z.object({
  version: z.string().optional(),
  ext: z.array(z.string()).optional(),
  profile: z.array(z.string()).optional(),
  meta: metaSchema.optional(),
});
/** The top-level `jsonapi` member - inferred from {@link jsonApiObjectSchema}. */
export type JsonApiObject = z.infer<typeof jsonApiObjectSchema>;
