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
 * Options for a JSON:API document — the resource-object options (per-entity
 * `relationships`) plus an optional typed schema for the compound-document
 * `included` array. When `included` is omitted the array stays permissive
 * (`anyResourceObjectSchema`); pass a typed resource-object schema (or a union
 * of them) to type each `included` member's `attributes` on the wire.
 */
export interface DocumentOptions extends ResourceObjectOptions {
  included?: ZodType;
}

/**
 * Builds the JSON:API document schema for a SINGLE resource —
 * `{ data: resourceObject, included?, links?, meta?, jsonapi? }`.
 *
 * @param type - the JSON:API resource type name (e.g. `articles`) stamped on every resource object
 * @param attributes - the entity's attributes schema (derived from its row DTO)
 * @param options - optional per-entity `relationships` schema and typed `included` member schema
 */
export function resourceDocument<A extends ZodType>(
  type: string,
  attributes: A,
  options?: DocumentOptions,
) {
  return z.object({
    data: jsonApiResource(type, attributes, options),
    included: z.array(options?.included ?? anyResourceObjectSchema).optional(),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}

/**
 * Builds the JSON:API document schema for a COLLECTION —
 * `{ data: resourceObject[], included?, links (pagination)?, meta?, jsonapi? }`.
 *
 * @param type - the JSON:API resource type name (e.g. `articles`) stamped on every resource object
 * @param attributes - the entity's attributes schema (derived from its row DTO)
 * @param options - optional per-entity `relationships` schema and typed `included` member schema
 */
export function resourceCollectionDocument<A extends ZodType>(
  type: string,
  attributes: A,
  options?: DocumentOptions,
) {
  return z.object({
    data: z.array(jsonApiResource(type, attributes, options)),
    included: z.array(options?.included ?? anyResourceObjectSchema).optional(),
    links: paginationLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}
