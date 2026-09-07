import { z } from 'zod';
import type { ZodObject, ZodType } from 'zod';
import { metaSchema, resourceIdentifierSchema, resourceLinksSchema } from './primitives.js';
import type { RequestedDocumentShape, ResourceSerializer, Row } from './serialize.js';

/** What a relationship needs from the resource it points at, so this module never imports the descriptor. */
export interface RelatedResource {
  readonly type: string;
  readonly relationships: Readonly<Record<string, RelationshipDef>>;
  /** This type's declared attributes - the keys are the projection, so they are also what a fieldset may name. */
  readonly attributes: ZodObject;
  /** This type's resource object schema - what a document validates its `data` and `included` against. */
  readonly resourceObject: ZodType;
  /** This type's serializer under one request, which is what carries a sparse fieldset into `included`. */
  serializerFor(requested?: RequestedDocumentShape): ResourceSerializer;
}

/** A relationship: the resource it points at, how many, and how to read it off a row. */
export interface RelationshipDef {
  readonly cardinality: 'one' | 'many';
  /** A thunk, so two resources may name each other without a module-evaluation cycle. */
  readonly related: () => RelatedResource;
  /** Reads the related row(s) off the primary row; what ts-japi's `Relator` fetches. */
  readonly read: (row: Row) => unknown;
}

/** Declares a to-one relationship - its `data` is a single identifier, or null. */
export function toOne(related: () => RelatedResource, read: (row: Row) => unknown): RelationshipDef {
  return { cardinality: 'one', related, read };
}

/** Declares a to-many relationship - its `data` is an array of identifiers. */
export function toMany(related: () => RelatedResource, read: (row: Row) => unknown): RelationshipDef {
  return { cardinality: 'many', related, read };
}

/** The linkage schema for one relationship, pinned to the related `type` so a wrong type fails the parse. */
export function relationshipSchema(def: RelationshipDef): ZodType {
  const identifier = resourceIdentifierSchema.extend({ type: z.literal(def.related().type) });
  return z.object({
    data: (def.cardinality === 'one' ? identifier.nullable() : z.array(identifier)).optional(),
    links: resourceLinksSchema.optional(),
    meta: metaSchema.optional(),
  });
}

/** The `relationships` member for a whole resource - one key per declaration, absent when it declares none. */
export function relationshipsSchema(
  relationships: Readonly<Record<string, RelationshipDef>>,
): ZodType | undefined {
  const entries = Object.entries(relationships);
  if (entries.length === 0) return undefined;
  return z.object(Object.fromEntries(entries.map(([name, def]) => [name, relationshipSchema(def).optional()])));
}

/**
 * Every resource reachable from `root` through its relationships, `root` first, each visited once.
 *
 * This is what calls the thunks, so it runs on first use rather than at declaration - two resources naming
 * each other are both defined by then, which is the whole reason the declaration holds a thunk.
 */
export function reachableResources(root: RelatedResource): RelatedResource[] {
  const seen = new Map<string, RelatedResource>();
  const visit = (resource: RelatedResource): void => {
    if (seen.has(resource.type)) return;
    seen.set(resource.type, resource);
    for (const def of Object.values(resource.relationships)) visit(def.related());
  };
  visit(root);
  return [...seen.values()];
}
