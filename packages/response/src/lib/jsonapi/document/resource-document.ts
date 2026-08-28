import { z, type ZodType } from 'zod';
import { paginationLinksSchema, resourceLinksSchema } from './links.js';
import {
  anyResourceObjectSchema,
  jsonApiResource,
  metaSchema,
  type ResourceObjectOptions,
} from './resource-object.js';

/** The JSON:API top-level `jsonapi` member (spec version + meta). */
export const jsonApiObjectSchema = z.object({
  version: z.string().optional(),
  meta: metaSchema.optional(),
});

/**
 * The resource-object options plus a schema for the compound-document `included` members; omitting
 * `included` leaves that array permissive (`anyResourceObjectSchema`), typing no member's `attributes`.
 */
export interface DocumentOptions extends ResourceObjectOptions {
  included?: ZodType;
}

/** The document schema for a SINGLE resource - `{ data: resourceObject, included?, links?, meta?, jsonapi? }`. */
export function resourceDocument<A extends ZodType>(
  type: string,
  attributes: A,
  options?: DocumentOptions,
): z.ZodObject<
  {
    data: ReturnType<typeof jsonApiResource<A>>;
    included: z.ZodOptional<z.ZodArray<ZodType>>;
    links: z.ZodOptional<typeof resourceLinksSchema>;
    meta: z.ZodOptional<typeof metaSchema>;
    jsonapi: z.ZodOptional<typeof jsonApiObjectSchema>;
  },
  z.core.$strip
> {
  return z.object({
    data: jsonApiResource(type, attributes, options),
    included: z.array(options?.included ?? anyResourceObjectSchema).optional(),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}

/** The document schema for a COLLECTION - `{ data: resourceObject[], included?, links?, meta?, jsonapi? }`. */
export function resourceCollectionDocument<A extends ZodType>(
  type: string,
  attributes: A,
  options?: DocumentOptions,
): z.ZodObject<
  {
    data: z.ZodArray<ReturnType<typeof jsonApiResource<A>>>;
    included: z.ZodOptional<z.ZodArray<ZodType>>;
    links: z.ZodOptional<typeof paginationLinksSchema>;
    meta: z.ZodOptional<typeof metaSchema>;
    jsonapi: z.ZodOptional<typeof jsonApiObjectSchema>;
  },
  z.core.$strip
> {
  return z.object({
    data: z.array(jsonApiResource(type, attributes, options)),
    included: z.array(options?.included ?? anyResourceObjectSchema).optional(),
    links: paginationLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}
