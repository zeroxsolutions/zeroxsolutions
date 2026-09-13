import { Relator } from 'ts-japi';
import type { output, ZodObject, ZodType } from 'zod';
import {
  collectionDocumentSchema,
  resourceDocumentSchema,
  resourceObjectSchema,
  type CollectionDocument,
  type ResourceDocument,
} from './document.js';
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
  readonly document: ZodType<ResourceDocument<output<A>>>;
  /** The collection document schema - the same members with `data` an array. */
  readonly collectionDocument: ZodType<CollectionDocument<output<A>>>;
  /**
   * Serializes one row into a single-resource document.
   *
   * @param requested - a sparse fieldset drops attributes at RUNTIME that the declared type still names.
   */
  serialize(row: Row, requested?: RequestedDocumentShape): Promise<ResourceDocument<output<A>>>;
  /** Serializes rows into a collection document, merging in pagination `links` and `meta`. */
  serializeMany(
    rows: Row[],
    extras?: CollectionExtras,
    requested?: RequestedDocumentShape,
  ): Promise<CollectionDocument<output<A>>>;
}

/**
 * How many requested shapes one resource keeps a serializer for. The shape is spelled by the caller's
 * query, so past this bound a serializer is built for the call and not kept.
 */
const MAX_KEPT_SERIALIZERS = 64;

/**
 * The cache key for a requested shape: its content, not its identity. A route parses a fresh object on
 * every request, so an identity key keeps one serializer per request for the life of the process.
 */
function shapeKey(requested: RequestedDocumentShape | undefined): string {
  return JSON.stringify([requested?.fields ?? null, requested?.include ?? null]);
}

/** Declares a JSON:API resource type - its `type`, the schema of its `attributes`, and its relationships. */
export function jsonApiResource<A extends ZodObject>(
  type: string,
  attributes: A,
  options: ResourceOptions = {},
): JsonApiResource<A> {
  const relationships = options.relationships ?? {};
  // The attribute keys ARE the projection, so a row member the schema does not declare never reaches the wire.
  const projection = Object.fromEntries(Object.keys(attributes.shape).map((name) => [name, 1] as const));
  const serializers = new Map<string, ResourceSerializer>();
  let object: ZodType | undefined;
  let one: ZodType<ResourceDocument<output<A>>> | undefined;
  let many: ZodType<CollectionDocument<output<A>>> | undefined;

  const resource: JsonApiResource<A> = {
    type,
    attributes,
    relationships,
    get resourceObject(): ZodType {
      return (object ??= resourceObjectSchema(type, attributes, relationships));
    },
    get document(): ZodType<ResourceDocument<output<A>>> {
      return (one ??= resourceDocumentSchema<output<A>>(resource));
    },
    get collectionDocument(): ZodType<CollectionDocument<output<A>>> {
      return (many ??= collectionDocumentSchema<output<A>>(resource));
    },
    serializerFor(requested?: RequestedDocumentShape): ResourceSerializer {
      const key = shapeKey(requested);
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
      if (serializers.size < MAX_KEPT_SERIALIZERS) serializers.set(key, serializer);
      return serializer;
    },
    serialize(row: Row, requested?: RequestedDocumentShape): Promise<ResourceDocument<output<A>>> {
      // ts-japi hands back an untyped object; the declared attributes are this resource's own schema.
      return serializeResource(resource.serializerFor(requested), row) as unknown as Promise<
        ResourceDocument<output<A>>
      >;
    },
    serializeMany(
      rows: Row[],
      extras?: CollectionExtras,
      requested?: RequestedDocumentShape,
    ): Promise<CollectionDocument<output<A>>> {
      return serializeCollection(resource.serializerFor(requested), rows, extras) as unknown as Promise<
        CollectionDocument<output<A>>
      >;
    },
  };
  return resource;
}
