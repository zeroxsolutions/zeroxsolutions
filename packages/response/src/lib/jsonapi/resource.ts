import { Relator } from 'ts-japi';
import type { ZodObject, ZodType } from 'zod';
import { collectionDocumentSchema, resourceDocumentSchema, resourceObjectSchema } from './document.js';
import type { RelatedResource, RelationshipDef } from './relationship.js';
import {
  createSerializer,
  serializeCollection,
  serializeResource,
  type CollectionExtras,
  type RequestedDocumentShape,
  type ResourceSerializer,
  type Row,
} from './serialize.js';

/** Per-entity overrides for a resource declaration. */
export interface ResourceOptions {
  /** Relationships this resource declares, keyed by the member name they take in `relationships`. */
  relationships?: Readonly<Record<string, RelationshipDef>>;
}

/**
 * One resource type declared once: the schemas a route answers with, and the serializer that produces
 * them. A route's `responses` and its handler's document come off this same value, so the document the
 * handler emits is the one the route advertises.
 *
 * Its schemas are lazy getters because a relationship holds a THUNK: two resources may name each other,
 * and the graph is only walkable once every module has evaluated.
 */
export interface JsonApiResource<A extends ZodObject> extends RelatedResource {
  readonly attributes: A;
  /** The single-resource document schema - `{ data, included?, links?, meta?, jsonapi? }`. */
  readonly document: ZodType;
  /** The collection document schema - the same members with `data` an array. */
  readonly collectionDocument: ZodType;
  /** Serializes one row into a single-resource document. */
  serialize(row: Row, requested?: RequestedDocumentShape): Promise<Row>;
  /** Serializes rows into a collection document, merging in pagination `links` and `meta`. */
  serializeMany(rows: Row[], extras?: CollectionExtras, requested?: RequestedDocumentShape): Promise<Row>;
}

const NO_REQUEST = Symbol('no requested shape');

/** Declares a JSON:API resource type - its `type`, the schema of its `attributes`, and its relationships. */
export function jsonApiResource<A extends ZodObject>(
  type: string,
  attributes: A,
  options: ResourceOptions = {},
): JsonApiResource<A> {
  const relationships = options.relationships ?? {};
  // The attribute keys ARE the projection, so a row member the schema does not declare never reaches the wire.
  const projection = Object.fromEntries(Object.keys(attributes.shape).map((name) => [name, 1] as const));
  const serializers = new Map<RequestedDocumentShape | typeof NO_REQUEST, ResourceSerializer>();
  let object: ZodType | undefined;
  let one: ZodType | undefined;
  let many: ZodType | undefined;

  const resource: JsonApiResource<A> = {
    type,
    attributes,
    relationships,
    get resourceObject(): ZodType {
      return (object ??= resourceObjectSchema(type, attributes, relationships));
    },
    get document(): ZodType {
      return (one ??= resourceDocumentSchema(resource));
    },
    get collectionDocument(): ZodType {
      return (many ??= collectionDocumentSchema(resource));
    },
    serializerFor(requested?: RequestedDocumentShape): ResourceSerializer {
      const key = requested ?? NO_REQUEST;
      const built = serializers.get(key);
      if (built) return built;
      const relators = Object.fromEntries(
        Object.entries(relationships).map(([name, def]) => [
          name,
          new Relator<Row>(
            async (row) => def.read(row) as Row | Row[] | null,
            // The lazy overload, so a pair of resources naming each other resolves on use, not on construction.
            () => def.related().serializerFor(requested),
            { relatedName: name },
          ),
        ]),
      );
      const serializer = createSerializer(type, { projection, relators }, requested);
      serializers.set(key, serializer);
      return serializer;
    },
    serialize(row: Row, requested?: RequestedDocumentShape): Promise<Row> {
      return serializeResource(resource.serializerFor(requested), row);
    },
    serializeMany(
      rows: Row[],
      extras?: CollectionExtras,
      requested?: RequestedDocumentShape,
    ): Promise<Row> {
      return serializeCollection(resource.serializerFor(requested), rows, extras);
    },
  };
  return resource;
}
