import { z } from 'zod';

/** A JSON:API link — either a URL string or a link object carrying `href` (+ optional metadata). */
export const linkSchema = z.union([
  z.string(),
  z.object({ href: z.string(), meta: z.record(z.string(), z.unknown()).optional() }),
]);
/** A JSON:API link value — inferred from {@link linkSchema}. */
export type Link = z.infer<typeof linkSchema>;

/** Links attached to a single resource object (`self`, `related`). */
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
/** Collection pagination links — inferred from {@link paginationLinksSchema}. */
export type PaginationLinks = z.infer<typeof paginationLinksSchema>;
