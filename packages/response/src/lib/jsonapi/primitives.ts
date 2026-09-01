import { z } from 'zod';

/** The free-form JSON:API `meta` member - any JSON object. */
export const metaSchema = z.record(z.string(), z.unknown());

/** A JSON:API link - either a URL string or a link object carrying `href` and optional metadata. */
export const linkSchema = z.union([z.string(), z.object({ href: z.string(), meta: metaSchema.optional() })]);
/** A JSON:API link value - inferred from {@link linkSchema}. */
export type Link = z.infer<typeof linkSchema>;

/** The `self`/`related` pair a resource object and a relationship both carry. */
export const resourceLinksSchema = z.object({
  self: linkSchema.optional(),
  related: linkSchema.optional(),
});

/** Collection pagination links: `self` plus the nullable `first`/`prev`/`next`/`last` navigation. */
export const paginationLinksSchema = z.object({
  self: linkSchema.optional(),
  first: linkSchema.nullable().optional(),
  prev: linkSchema.nullable().optional(),
  next: linkSchema.nullable().optional(),
  last: linkSchema.nullable().optional(),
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
