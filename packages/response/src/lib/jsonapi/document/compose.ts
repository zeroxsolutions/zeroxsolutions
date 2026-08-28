import type { z } from 'zod';
import type { PaginationLinks } from './links.js';
import type { metaSchema, ResourceObject } from './resource-object.js';
import type { jsonApiObjectSchema } from './resource-document.js';

/** A top-level document as code holds it while composing a response - single or collection, of no one entity. */
export interface JsonApiDocument {
  jsonapi?: z.infer<typeof jsonApiObjectSchema>;
  data?: ResourceObject | ResourceObject[] | null;
  included?: ResourceObject[];
  links?: PaginationLinks;
  meta?: z.infer<typeof metaSchema>;
}

/** Every resource object a document carries - its primary `data` (single or array) plus any `included`. */
export function documentResources(doc: JsonApiDocument): ResourceObject[] {
  const primary = Array.isArray(doc.data) ? doc.data : doc.data ? [doc.data] : [];
  return [...primary, ...(doc.included ?? [])];
}

/**
 * Applies sparse fieldsets to an already serialized document, narrowing each targeted resource object to
 * the attributes and relationships its set names and returning a new document; a type with no set keeps
 * everything. {@link createSerializer} does this at build time and cannot reach a relator's own
 * serializer, so a composer assembling `included` from several sources narrows here instead.
 *
 * @param fields - the parsed `{ [type]: fieldName[] }` map; empty applies no narrowing
 */
export function applyFields(
  doc: JsonApiDocument,
  fields: Record<string, readonly string[]>,
): JsonApiDocument {
  if (Object.keys(fields).length === 0) return doc;
  const narrow = (resource: ResourceObject): ResourceObject => {
    const allow = fields[resource.type];
    if (!allow) return resource;
    const allowed = new Set(allow);
    const pick = <T>(bag: Record<string, T> | undefined): Record<string, T> | undefined =>
      bag &&
      (Object.fromEntries(
        Object.entries(bag).filter(([key]) => allowed.has(key)),
      ) as Record<string, T>);
    return {
      ...resource,
      ...(resource.attributes ? { attributes: pick(resource.attributes) ?? {} } : {}),
      ...(resource.relationships
        ? { relationships: pick(resource.relationships) ?? {} }
        : {}),
    };
  };
  return {
    ...doc,
    data: Array.isArray(doc.data)
      ? doc.data.map(narrow)
      : doc.data
        ? narrow(doc.data)
        : doc.data,
    ...(doc.included ? { included: doc.included.map(narrow) } : {}),
  };
}

/**
 * Merges related resource objects into a document's `included`, de-duplicated by `type` + `id` and never
 * echoing a resource already in the primary `data`, which the standard forbids.
 */
export function mergeIncluded(
  doc: JsonApiDocument,
  resources: readonly ResourceObject[],
): JsonApiDocument {
  if (resources.length === 0) return doc;
  const key = (resource: ResourceObject): string => `${resource.type}:${resource.id}`;
  const primaryKeys = new Set(
    (Array.isArray(doc.data) ? doc.data : doc.data ? [doc.data] : []).map(key),
  );
  const byKey = new Map<string, ResourceObject>();
  for (const resource of [...(doc.included ?? []), ...resources]) {
    const id = key(resource);
    if (!primaryKeys.has(id) && !byKey.has(id)) byKey.set(id, resource);
  }
  const included = [...byKey.values()];
  return included.length > 0 ? { ...doc, included } : doc;
}
