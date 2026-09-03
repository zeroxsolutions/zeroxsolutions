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

/** A JSON:API link - a URI-reference, a link object, or `null` where the link does not exist. */
export const linkSchema = z.union([
  z.string(),
  z.object({ href: z.string(), describedby: describedbySchema.optional(), ...linkTarget }),
  z.null(),
]);
/** A JSON:API link value - inferred from {@link linkSchema}. */
export type Link = z.infer<typeof linkSchema>;

/** The `self`/`related` pair a resource object and a relationship both carry. */
export const resourceLinksSchema = z.object({
  self: linkSchema.optional(),
  related: linkSchema.optional(),
});
/** A resource object's links - inferred from {@link resourceLinksSchema}. */
export type ResourceLinks = z.infer<typeof resourceLinksSchema>;

/** Collection pagination links: `self` plus the `first`/`prev`/`next`/`last` navigation, each null at the page that has none. */
export const paginationLinksSchema = z.object({
  self: linkSchema.optional(),
  first: linkSchema.optional(),
  prev: linkSchema.optional(),
  next: linkSchema.optional(),
  last: linkSchema.optional(),
});
/** Collection pagination links - inferred from {@link paginationLinksSchema}. */
export type PaginationLinks = z.infer<typeof paginationLinksSchema>;

/** A resource identifier object - the `{ type, id }` linkage that points at another resource. */
export const resourceIdentifierSchema = z.object({ type: z.string(), id: z.string() });
/** A type-and-id resource identifier - inferred from {@link resourceIdentifierSchema}. */
export type ResourceIdentifier = z.infer<typeof resourceIdentifierSchema>;

/** The top-level `jsonapi` member - the spec version this document is written to, plus meta. */
export const jsonApiObjectSchema = z.object({
  version: z.string().optional(),
  meta: metaSchema.optional(),
});
/** The top-level `jsonapi` member - inferred from {@link jsonApiObjectSchema}. */
export type JsonApiObject = z.infer<typeof jsonApiObjectSchema>;
