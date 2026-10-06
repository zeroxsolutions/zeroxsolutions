import { z } from 'zod';
import { jsonApiObjectSchema, linkSchema, metaSchema } from '../primitives.js';

/** Where in the request a JSON:API error originates (spec: error object `source`). */
export const errorSourceSchema = z
  .object({
    pointer: z.string(),
    parameter: z.string(),
    header: z.string(),
  })
  .partial();
export type ErrorSource = z.infer<typeof errorSourceSchema>;

/** An error object's `links`: a page about this occurrence, and a page about its type of problem. */
export const errorLinksSchema = z.object({ about: linkSchema, type: linkSchema }).partial();
export type ErrorLinks = z.infer<typeof errorLinksSchema>;

/** A single JSON:API error object: every member is optional, and at least one is present. */
export const errorObjectSchema = z
  .object({
    id: z.string(),
    links: errorLinksSchema,
    status: z.string(),
    code: z.string(),
    title: z.string(),
    detail: z.string(),
    source: errorSourceSchema,
    meta: metaSchema,
  })
  .partial()
  .refine((object) => Object.keys(object).length > 0, { message: 'An error object carries at least one member.' });
export type ErrorObject = z.infer<typeof errorObjectSchema>;

/**
 * A JSON:API error document - a top-level `errors` array of at least one member, which never carries `data`.
 *
 * Strict at the top level: the standard forbids any top-level member beyond these (extension members
 * aside), which is what refuses a document that carries both `errors` and `data`.
 *
 * Nothing here renders the top-level `meta` or `links`. They are declared so the schema `errorResponse` publishes is
 * the whole document, and a client parsing another server's document keeps them.
 */
export const errorDocumentSchema = z
  .strictObject({
    errors: z.array(errorObjectSchema).min(1),
    meta: metaSchema.optional(),
    links: z.object({ self: linkSchema, describedby: linkSchema }).partial().optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  })
  // Every failure status of every route answers this document, so it is published once, as a component.
  .meta({ id: 'ErrorDocument' });
export type ErrorDocument = z.infer<typeof errorDocumentSchema>;
