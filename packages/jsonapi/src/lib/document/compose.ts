import type { z } from 'zod';
import type { PaginationLinks } from './links.js';
import type { metaSchema, ResourceObject } from './resource-object.js';
import type { jsonApiObjectSchema } from './resource-document.js';

/**
 * A top-level document as code holds it while composing a response - single or collection, of no
 * particular entity.
 *
 * The document schemas beside this one are per-entity: `type` is a literal and `attributes` a derived
 * schema, which is what a route needs to declare its contract. A composition step works on the document
 * after it is serialized, where the entity is no longer in the type - hence a second, untyped shape.
 */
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
 * Applies sparse fieldsets to a document already serialized - narrowing each resource object whose
 * `type` has a requested set to the members it names, attributes and relationships alike, since the
 * standard calls both of them fields. A type with no requested set keeps everything. Returns a new
 * document; the input is not mutated.
 *
 * `createSerializer` takes the same fieldset and is the better place for it when every serializer
 * involved can be built per request. It cannot narrow a resource whose serializer was built elsewhere -
 * a relator carries its own - so a composer that assembles `included` from several sources, or holds
 * its serializers at module level, narrows here instead.
 *
 * @param doc - the serialized document (`data` + optional `included`)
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
    const pick = <T>(bag: Record<string, T> | undefined) =>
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
 * Merges related resource objects into a document's `included`, de-duplicated by `type` + `id` and
 * never echoing a resource already in the primary `data`, which the standard forbids.
 *
 * @param doc - the primary document
 * @param resources - the related resource objects to compound in
 */
export function mergeIncluded(
  doc: JsonApiDocument,
  resources: readonly ResourceObject[],
): JsonApiDocument {
  if (resources.length === 0) return doc;
  const key = (resource: ResourceObject) => `${resource.type}:${resource.id}`;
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
