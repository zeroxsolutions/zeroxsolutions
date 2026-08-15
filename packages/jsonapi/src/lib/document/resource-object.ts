import { z, type ZodType } from 'zod';
import { resourceLinksSchema } from './links.js';
import { relationshipSchema } from './relationship.js';

/** The free-form JSON:API `meta` member. */
export const metaSchema = z.record(z.string(), z.unknown());

/** Options for {@link jsonApiResource}. */
export interface ResourceObjectOptions {
  /** Per-entity relationships schema; defaults to a permissive relationships map. */
  relationships?: ZodType;
}

/**
 * Wraps an `attributes` schema into a JSON:API resource object schema —
 * `{ type, id, attributes, relationships?, links?, meta? }`.
 *
 * @param type - the resource type (e.g. `'students'`), enforced as a literal
 * @param attributes - the entity's attributes schema, derived from its row DTO
 * @param options - optional per-entity relationships schema
 */
export function jsonApiResource<A extends ZodType>(
  type: string,
  attributes: A,
  options: ResourceObjectOptions = {},
) {
  return z.object({
    type: z.literal(type),
    id: z.string(),
    attributes,
    relationships: (options.relationships ?? z.record(z.string(), relationshipSchema)).optional(),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
  });
}

/** A permissive resource object for heterogeneous `included` members (attributes left untyped). */
export const anyResourceObjectSchema = z.object({
  type: z.string(),
  id: z.string(),
  attributes: metaSchema.optional(),
  relationships: z.record(z.string(), relationshipSchema).optional(),
  links: resourceLinksSchema.optional(),
  meta: metaSchema.optional(),
});

/**
 * A resource object as code holds it, rather than as a schema validates it - the inferred shape of
 * {@link anyResourceObjectSchema}. Anything composing a document after serialization needs this, and a
 * hand-written equivalent loses what the schema knows: `relationships` becomes a bare record, so every
 * read of a linkage casts to rediscover that it is `{type,id} | {type,id}[] | null`.
 */
export type ResourceObject = z.infer<typeof anyResourceObjectSchema>;
