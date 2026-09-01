import { z } from 'zod';
import type { ZodObject, ZodType } from 'zod';
import { jsonApiObjectSchema, metaSchema, paginationLinksSchema, resourceLinksSchema } from './primitives.js';
import { relationshipsSchema, reachableResources, type RelatedResource, type RelationshipDef } from './relationship.js';

/** Wraps `attributes` into a resource object - `{ type, id, attributes, relationships?, links?, meta? }`. */
export function resourceObjectSchema(
  type: string,
  attributes: ZodObject,
  relationships: Readonly<Record<string, RelationshipDef>> = {},
): ZodType {
  const linkage = relationshipsSchema(relationships);
  return z.object({
    type: z.literal(type),
    id: z.string(),
    attributes,
    ...(linkage ? { relationships: linkage.optional() } : {}),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
  });
}

/**
 * The `included` member: every resource reachable from `root`, as a union over their resource objects.
 *
 * A one-resource graph has no union to build, so its `included` is that resource's own array - a
 * self-referential include (`?include=parent`) is the case that reaches it.
 */
function includedSchema(root: RelatedResource): ZodType {
  const reachable = reachableResources(root);
  const [only] = reachable;
  return reachable.length === 1
    ? z.array(only?.resourceObject ?? z.never())
    : z.array(z.union(reachable.map((resource) => resource.resourceObject)));
}

/** The document for a SINGLE resource - `{ data, included?, links?, meta?, jsonapi? }`. */
export function resourceDocumentSchema(root: RelatedResource): ZodType {
  return z.object({
    data: root.resourceObject,
    included: includedSchema(root).optional(),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}

/** The document for a COLLECTION - the same members, with `data` an array and paginated `links`. */
export function collectionDocumentSchema(root: RelatedResource): ZodType {
  return z.object({
    data: z.array(root.resourceObject),
    included: includedSchema(root).optional(),
    links: paginationLinksSchema.optional(),
    meta: metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  });
}
