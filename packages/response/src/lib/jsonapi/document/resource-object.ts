import { z, type ZodType } from 'zod';
import { resourceLinksSchema } from './links.js';
import { relationshipSchema } from './relationship.js';

/** The free-form JSON:API `meta` member. */
export const metaSchema = z.record(z.string(), z.unknown());

/** Per-entity overrides for a resource-object schema. */
export interface ResourceObjectOptions {
  /** Per-entity relationships schema; defaults to a permissive relationships map. */
  relationships?: ZodType;
}

/** Wraps `attributes` into a resource-object schema - `{ type, id, attributes, relationships?, links?, meta? }`. */
export function jsonApiResource<A extends ZodType>(
  type: string,
  attributes: A,
  options: ResourceObjectOptions = {},
): z.ZodObject<
  {
    type: z.ZodLiteral<string>;
    id: z.ZodString;
    attributes: A;
    relationships: z.ZodOptional<ZodType>;
    links: z.ZodOptional<typeof resourceLinksSchema>;
    meta: z.ZodOptional<typeof metaSchema>;
  },
  z.core.$strip
> {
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

/** A resource object as code holds it after serialization, rather than as a schema validates it. */
export type ResourceObject = z.infer<typeof anyResourceObjectSchema>;
