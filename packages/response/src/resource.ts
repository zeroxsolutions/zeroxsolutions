import { Relator } from 'ts-japi';
import { z } from 'zod';
import type { output, ZodObject, ZodType } from 'zod';
import { collectionBuilder, type CollectionBuilder, type CollectionRequest } from './collection-builder.js';
import {
  collectionDocumentSchema,
  resourceDocumentSchema,
  resourceObjectSchema,
  type CollectionDocument,
  type CollectionDocumentFor,
  type ResourceDocument,
} from './document.js';
import type { LinkagesOf } from './document-graph.js';
import { loadedRelated, loadIncludedRows } from './document-load.js';
import { isMemberName } from './member-name.js';
import { loadContext, type LoadContextArguments, type RelatedResource, type RelationshipDef } from './relationship.js';
import { assertRowCodec } from './row-codec.js';
import {
  assertRowId,
  createSerializer,
  serializeCollection,
  serializeResource,
  type CollectionExtras,
  type LoadedRows,
  type RequestedDocumentShape,
  type ResourceSerializer,
  type Row,
} from './serialize.js';

/** The context every loader in a relationship map runs under. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- never and unknown both broke every relationship's own context here; any is this covariant match's wildcard. */
type ContextOfRelationships<R> = R[keyof R] extends RelationshipDef<infer C, any> ? C : unknown;

/** What the graph types read of a resource: its type, its relationships and its declared id. */
interface ResourceNode<T, R, I extends string> {
  readonly type: T;
  readonly relationships: R;
  readonly id: ZodType<I, I>;
}

/**
 * The single-resource document a resource answers: its attributes, its id and its linkage. A conditional, so a route's
 * emitted declaration spells the resolved document and never the relationship graph `R`.
 */
export type ResourceDocumentOf<A extends ZodObject, T, R, I extends string, O = never> = R extends unknown
  ? ResourceDocument<output<A>, I, LinkagesOf<ResourceNode<T, R, I>>, O>
  : never;

/**
 * The collection document a resource answers, with the `meta` and `links` a route declared and the `meta` (`O`) each
 * of its resource objects carries.
 */
export type CollectionDocumentOf<
  A extends ZodObject,
  T,
  R,
  I extends string,
  M = never,
  L = never,
  O = never,
> = R extends unknown ? CollectionDocument<output<A>, M, L, I, LinkagesOf<ResourceNode<T, R, I>>, O> : never;

/** The `meta` each resource object of a type carries, read off the row it is serialized from. */
export interface ResourceMeta<I extends string, M extends Record<string, unknown>> {
  /** What the documents advertise and parse the member against. */
  readonly schema: ZodType<M>;
  /** Called once per resource object, primary or included; a linkage pointing at the type carries no meta. */
  readonly of: (row: Row<I>) => M;
}

/** Per-entity overrides for a resource declaration. */
export interface ResourceOptions<R, I extends string = string, M extends Record<string, unknown> = never, D = never> {
  /** Relationships this resource declares, keyed by the member name they take in `relationships`. */
  relationships?: R;
  /**
   * The id as the wire carries it, which types `data.id` in every document and the `id` of every row serialized. Pass
   * the wire half of a codec (a TypeID codec's `.in`), never the codec: a client reading the document back keeps the id
   * it was sent. Omitted, the id is any text.
   */
  id?: ZodType<I, I>;
  /** The meta every resource object of this type carries, read off its row. */
  meta?: ResourceMeta<I, M>;
  /**
   * The codec from a row as the domain holds it to the row this resource serializes: its `id`, its attributes, and
   * the member each relationship's `read` takes. `collection` encodes every row through it, and so does every
   * document whose loader answers rows of this type, which therefore answers domain rows. Omitted, rows are taken as
   * the wire rows they already are.
   */
  row?: ZodType<D, Row>;
}

/** The rows `collection` takes: domain rows where the resource declares a row codec, wire rows otherwise. */
export type CollectionRowOf<I extends string, D> = [D] extends [never] ? Row<I> : D;

/**
 * One resource type declared once: the schemas a route answers with, and the serializer that produces
 * them. A route's `responses` and its handler's document come off this same value, so the document the
 * handler emits is the one the route advertises.
 *
 * Its schemas are lazy getters because a relationship holds a THUNK: two resources may name each other,
 * and the graph is only walkable once every module has evaluated.
 *
 * `C` is the context its loaders are called with, inferred from the relationships it declares and from
 * the resources they point at, so every resource in one document's graph loads under one context. `O` is the `meta`
 * each of its resource objects carries, `never` where it declares none.
 */
export interface JsonApiResource<
  A extends ZodObject,
  C = unknown,
  T extends string = string,
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- R and C are independent parameters here; never/unknown fail to satisfy RelatedResource<C> for an unresolved C. */
  R extends Readonly<Record<string, RelationshipDef<any, any>>> = Readonly<Record<string, RelationshipDef<C>>>,
  I extends string = string,
  O = never,
  D = never,
> extends RelatedResource<C> {
  readonly type: T;
  readonly attributes: A;
  readonly relationships: R;
  /** The id as the wire carries it: the declared one, or any text. */
  readonly id: ZodType<I, I>;
  /** The codec from a domain row to the row this resource serializes, where it declares one. */
  readonly row: ZodType<D, Row> | undefined;
  /** The single-resource document schema - `{ data, included?, links?, meta?, jsonapi? }`. */
  readonly document: ZodType<ResourceDocumentOf<A, T, R, I, O>>;
  /** The collection document schema - the same members with `data` an array. */
  readonly collectionDocument: ZodType<CollectionDocumentOf<A, T, R, I, never, never, O>>;
  /**
   * Serializes one row into a single-resource document.
   *
   * @param requested - a sparse fieldset drops attributes at RUNTIME that the declared type still names,
   *   and an included relationship that declares a loader is loaded before the document is built
   * @param context - what the loaders are given; the call takes it only where a loader is reachable
   */
  serialize(
    row: Row<I>,
    requested?: RequestedDocumentShape,
    ...context: LoadContextArguments<C>
  ): Promise<ResourceDocumentOf<A, T, R, I, O>>;
  /**
   * Serializes rows into a collection document, merging in pagination `links` and `meta`.
   *
   * Typed off `extras`: a member passed is a member present, so the result checks against what the route
   * declared with `listResponse`. A key that is neither `links` nor `meta` is refused, since the
   * serializer drops it unsent.
   */
  serializeMany<X extends CollectionExtras = Record<never, never>>(
    rows: Row<I>[],
    extras?: X & Record<Exclude<keyof X, keyof CollectionExtras>, never>,
    requested?: RequestedDocumentShape,
    ...context: LoadContextArguments<C>
  ): Promise<CollectionDocumentFor<output<A>, X, I, LinkagesOf<ResourceNode<T, R, I>>, O>>;
  /**
   * Starts one read's collection document. Each row is encoded through the declared row codec, or taken as a wire
   * row where none is declared. `query` is the guarded query: its `fields` and `include` shape the document, and its
   * `offset` and `limit` are the window `paged` pages by.
   */
  collection(
    rows: readonly CollectionRowOf<I, D>[],
    query?: CollectionRequest,
  ): CollectionBuilder<output<A>, I, LinkagesOf<ResourceNode<T, R, I>>, O, C>;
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

/** A relationship map's own names, and none where the map is the empty default. */
type RelationshipName<R> = string extends keyof R ? never : keyof R & string;

/**
 * `never` where a name breaks the standard's one field namespace (an attribute or relationship named `type` or `id`,
 * or a name that is both), which turns the declaring call into a compile error.
 */
type FieldNamespace<A extends ZodObject, R> = [
  (keyof A['shape'] & string & ('type' | 'id' | RelationshipName<R>)) | (RelationshipName<R> & ('type' | 'id')),
] extends [never]
  ? unknown
  : never;

/**
 * Steps past the wrappers that change presence or transport, not shape, as a declaration's schemas nest:
 * optional/nullable/default, an array's element, a union's members, and a pipe's `in` - which is what a
 * `.transform()` or `.pipe()` compiles to, so a nested object behind either is still checked.
 *
 * A `z.record()` and a `z.lazy()` schema are left unwalked on purpose: a record's keys are the caller's
 * own data, not members this declaration names, and a lazy schema resolves its inner type only on use,
 * which is past the point this walk runs.
 */
function membersOf(schema: ZodType): ZodType[] {
  const def = schema.def as { type: string; innerType?: ZodType; element?: ZodType; options?: ZodType[]; in?: ZodType };
  if (def.innerType) return membersOf(def.innerType);
  if (def.type === 'array' && def.element) return membersOf(def.element);
  if (def.type === 'union' && def.options) return def.options.flatMap(membersOf);
  if (def.type === 'pipe' && def.in) return membersOf(def.in);
  return [schema];
}

/** Every member name an attribute schema declares, at every depth. */
function memberNames(schema: ZodType): string[] {
  return membersOf(schema).flatMap((member) =>
    member instanceof z.ZodObject
      ? Object.entries(member.shape as Record<string, ZodType>).flatMap(([name, inner]) => [
          name,
          ...memberNames(inner),
        ])
      : [],
  );
}

/**
 * @throws Error on a type or member name the standard does not allow, a name outside the one field namespace, or an
 *   attribute that republishes a relationship's own reference as a foreign key
 */
function assertDeclaration(
  type: string,
  attributes: ZodObject,
  // Only `cardinality` is read here; the full `RelationshipDef<C, R>` is contravariant in `C` through its
  // optional `load`, which makes a map typed with concrete C/R fail against one typed `any`/`any`.
  relationships: Readonly<Record<string, Pick<RelationshipDef<never, never>, 'cardinality'>>>,
): void {
  if (!isMemberName(type)) throw new Error(`"${type}" is not a legal JSON:API type.`);
  const attributeNames = Object.keys(attributes.shape);
  for (const name of [...memberNames(attributes), ...Object.keys(relationships)]) {
    if (!isMemberName(name)) throw new Error(`"${name}" is not a legal JSON:API member name on "${type}".`);
  }
  for (const name of [...attributeNames, ...Object.keys(relationships)]) {
    if (name === 'type' || name === 'id') throw new Error(`"${type}" cannot declare a field named "${name}".`);
  }
  for (const [name, def] of Object.entries(relationships)) {
    if (attributeNames.includes(name))
      throw new Error(`"${type}" declares "${name}" as an attribute and a relationship.`);
    const keys = def.cardinality === 'one' ? [`${name}Id`, `${name}_id`] : [`${name}Ids`, `${name}_ids`];
    const foreignKey = keys.find((key) => attributeNames.includes(key));
    if (foreignKey)
      throw new Error(`"${type}" publishes "${foreignKey}"; the "${name}" relationship already carries it.`);
  }
}

/** Declares a JSON:API resource type - its `type`, the schema of its `attributes`, and its relationships. */
export function jsonApiResource<
  const T extends string,
  A extends ZodObject,
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- same bound as JsonApiResource's own R; never/unknown fail it there for the same reason. */
  const R extends Readonly<Record<string, RelationshipDef<any, any>>> = Readonly<Record<string, never>>,
  C = ContextOfRelationships<R>,
  const I extends string = string,
  M extends Record<string, unknown> = never,
  D = never,
>(
  type: T,
  attributes: A & FieldNamespace<A, R>,
  options: ResourceOptions<R, I, M, D> = {},
): JsonApiResource<A, C, T, R, I, M, D> {
  // Safe: when `relationships` is omitted, R is inferred as its own empty-relationships default above,
  // which `{}` already satisfies.
  const relationships = (options.relationships ?? {}) as R;
  assertDeclaration(type, attributes, relationships);
  if (options.row !== undefined) assertRowCodec(type, options.row, attributes);
  // The attribute keys ARE the projection, so a row member the schema does not declare never reaches the wire.
  const projection = Object.fromEntries(Object.keys(attributes.shape).map((name) => [name, 1] as const));
  const serializers = new Map<string, ResourceSerializer>();
  // Safe: omitted, `I` is its `string` default, which any text satisfies.
  const id = (options.id ?? z.string()) as ZodType<I, I>;
  // Safe: a serializer is handed only rows of this type, whose id `assertRowId` has already checked.
  const meta = options.meta?.of as ((row: Row) => M) | undefined;
  let object: ZodType | undefined;
  let one: ZodType<ResourceDocumentOf<A, T, R, I, M>> | undefined;
  let many: ZodType<CollectionDocumentOf<A, T, R, I, never, never, M>> | undefined;

  const resource: JsonApiResource<A, C, T, R, I, M, D> = {
    type,
    attributes,
    relationships,
    id,
    row: options.row,
    get resourceObject(): ZodType {
      return (object ??= resourceObjectSchema(type, attributes, relationships, id, options.meta?.schema));
    },
    get document(): ZodType<ResourceDocumentOf<A, T, R, I, M>> {
      // The schema is assembled through thunks, so nothing static carries the document; the declaration is its type.
      return (one ??= resourceDocumentSchema(resource) as unknown as ZodType<ResourceDocumentOf<A, T, R, I, M>>);
    },
    get collectionDocument(): ZodType<CollectionDocumentOf<A, T, R, I, never, never, M>> {
      return (many ??= collectionDocumentSchema(resource) as unknown as ZodType<
        CollectionDocumentOf<A, T, R, I, never, never, M>
      >);
    },
    serializerFor(requested?: RequestedDocumentShape, loaded?: LoadedRows): ResourceSerializer {
      const key = shapeKey(requested);
      const built = loaded === undefined ? serializers.get(key) : undefined;
      if (built) return built;
      const relators = Object.fromEntries(
        Object.entries(relationships).map(([name, def]) => [
          name,
          new Relator<Row>(
            async (row): Promise<Row | Row[] | null> => {
              const related =
                def.load === undefined ? (def.read(row) as Row | Row[] | null) : loadedRelated(def, row, loaded);
              // A relationship absent on the row reads back `undefined`, not the `null` its own type promises.
              for (const one of Array.isArray(related) ? related : related == null ? [] : [related]) {
                assertRowId(def.related().type, one);
              }
              return related;
            },
            // The lazy overload, so a pair of resources naming each other resolves on use, not on construction.
            () => def.related().serializerFor(requested, loaded),
            { relatedName: name },
          ),
        ]),
      );
      const serializer = createSerializer(type, { projection, relators }, requested, meta);
      // A serializer holding one document's loaded rows would answer the next request with them.
      if (loaded === undefined && serializers.size < MAX_KEPT_SERIALIZERS) serializers.set(key, serializer);
      return serializer;
    },
    async serialize(
      row: Row<I>,
      requested?: RequestedDocumentShape,
      ...context: LoadContextArguments<C>
    ): Promise<ResourceDocumentOf<A, T, R, I, M>> {
      assertRowId(type, row);
      const loaded = await loadIncludedRows(resource, [row], requested, loadContext(context));
      // ts-japi hands back an untyped object; the declared attributes are this resource's own schema.
      return serializeResource(resource.serializerFor(requested, loaded), row, loaded) as unknown as Promise<
        ResourceDocumentOf<A, T, R, I, M>
      >;
    },
    async serializeMany<X extends CollectionExtras = Record<never, never>>(
      rows: Row<I>[],
      extras?: X & Record<Exclude<keyof X, keyof CollectionExtras>, never>,
      requested?: RequestedDocumentShape,
      ...context: LoadContextArguments<C>
    ): Promise<CollectionDocumentFor<output<A>, X, I, LinkagesOf<ResourceNode<T, R, I>>, M>> {
      for (const row of rows) assertRowId(type, row);
      const loaded = await loadIncludedRows(resource, rows, requested, loadContext(context));
      return serializeCollection(resource.serializerFor(requested, loaded), rows, extras, loaded) as unknown as Promise<
        CollectionDocumentFor<output<A>, X, I, LinkagesOf<ResourceNode<T, R, I>>, M>
      >;
    },
    collection(
      rows: readonly CollectionRowOf<I, D>[],
      query?: CollectionRequest,
    ): CollectionBuilder<output<A>, I, LinkagesOf<ResourceNode<T, R, I>>, M, C> {
      // The builder is typed by this interface's own signature; inside, it builds the one document serializeMany does.
      return collectionBuilder(resource as never, rows, query) as unknown as CollectionBuilder<
        output<A>,
        I,
        LinkagesOf<ResourceNode<T, R, I>>,
        M,
        C
      >;
    },
  };
  return resource;
}
