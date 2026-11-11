import { Relator, Serializer, type DataDocument, type SerializerOptions } from 'ts-japi';
import { JSON_API_VERSION } from './media-type.js';
import type { PaginationLinks } from './primitives.js';

/** One row as a serializer hands it over. Its `id` is the resource id, which the standard makes a string. */
export interface Row<I extends string = string> {
  id: I;
  [member: string]: unknown;
}

/**
 * Refuses a row whose id is not a string at runtime. The type is the defence that matters: on a create this fires
 * after the write committed, so it only stops a wrong document from going out.
 *
 * @throws TypeError naming the resource type
 */
export function assertRowId(type: string, row: unknown): void {
  const id = (row as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') {
    throw new TypeError(`A "${type}" row carries a ${typeof id} id; a JSON:API id is a string.`);
  }
}

/**
 * The rows one document's relationship loaders answered, keyed by related type and then by id.
 *
 * A type listed here was loaded for this document, so it publishes exactly the rows its loader
 * answered. An id the loader was asked for and did not answer is linkage the parent row carried, and
 * there is no resource object for it.
 */
export type LoadedRows = ReadonlyMap<string, ReadonlyMap<string, Row>>;

/** A ts-japi serializer over rows. */
export type ResourceSerializer = Serializer<Row>;

type SerializerConfig = Partial<SerializerOptions<Row>>;

/**
 * The half of a parsed list query that shapes the response document, spelled with
 * `@zeroxsolutions/query`'s own member names so its parse result passes straight through; structural
 * rather than imported, because the dependency would be one-way and for two keys.
 */
export interface RequestedDocumentShape {
  /** Sparse fieldsets keyed by resource type. A type absent here is unrestricted. */
  fields?: Readonly<Record<string, readonly string[]>>;
  /** Relationship paths to include. Absent means a flat document. */
  include?: readonly string[];
}

/**
 * Whether the static projection publishes `name`, read so that a `0` counts as hidden under either mode.
 *
 * ts-japi 1.12.3 honours an all-`1` projection as a whitelist and an all-`0` one as a blacklist, but a
 * MIXED one as neither: `{a:1,b:0}` emits both `a` and `b`. A `0` is answered `false` here regardless, so
 * the projection built below is only ever a whitelist.
 *
 * An EMPTY projection emits no attribute at all in that version, so it is a whitelist of nothing rather
 * than a blacklist of nothing - which is why the blacklist reading below requires the projection to list
 * something.
 */
function publishes(projection: SerializerConfig['projection'], name: string): boolean {
  if (projection == null) return true;
  if (projection[name] === 0) return false;
  if (projection[name] === 1) return true;
  const configured = Object.values(projection);
  return configured.length > 0 && configured.every((value) => value !== 1);
}

/** Keeps the named relators, preserving whichever of ts-japi's three forms was given. */
function narrowRelators(
  relators: SerializerConfig['relators'],
  permitted: ReadonlySet<string>,
): SerializerConfig['relators'] {
  if (relators === undefined) return undefined;
  if (Array.isArray(relators)) return relators.filter((one) => permitted.has(one.relatedName));
  if (relators instanceof Relator) return permitted.has(relators.relatedName) ? relators : undefined;
  return Object.fromEntries(Object.entries(relators).filter(([name]) => permitted.has(name)));
}

/** Reads the `meta` one resource object carries off the row it is serialized from. */
export type ResourceMetaOf = (row: Row) => Record<string, unknown>;

/**
 * A serializer that puts a `meta` on each resource object it builds, primary or included, and none on a linkage.
 *
 * Not ts-japi 1.12.3's own `metaizers.resource`: that one also runs for every linkage pointing at the type, on a
 * related row that may be only the id its parent carried, so it would change the documents of resources that declare
 * no meta.
 */
class MetaSerializer extends Serializer<Row> {
  readonly #meta: ResourceMetaOf;

  constructor(type: string, options: SerializerConfig, meta: ResourceMetaOf) {
    super(type, options);
    this.#meta = meta;
  }

  override async createResource(
    ...args: Parameters<Serializer<Row>['createResource']>
  ): ReturnType<Serializer<Row>['createResource']> {
    const resource = await super.createResource(...args);
    resource.meta = this.#meta(args[0]);
    return resource;
  }
}

/**
 * A ts-japi serializer for a resource `type`, narrowed to the request's sparse fieldset and traversing
 * the relationship paths it asked to include - both halves of a resource's fields, since the standard
 * calls attributes and relationships alike its fields.
 *
 * The shape is applied by CONSTRUCTING the serializer, never by handing options to `serialize()`: in
 * ts-japi 1.12.3 a narrower projection passed there leaves the constructed one in force and narrows
 * nothing.
 *
 * @param meta - reads each resource object's `meta` off its row; omitted, a resource object carries none
 */
export function createSerializer(
  type: string,
  options?: SerializerConfig,
  requested?: RequestedDocumentShape,
  meta?: ResourceMetaOf,
): ResourceSerializer {
  const fields = requested?.fields?.[type];
  const include = requested?.include;

  const shaped: SerializerConfig = {
    ...options,
    ...(include === undefined ? {} : { include: [...include] }),
    ...(fields === undefined
      ? {}
      : {
          projection: Object.fromEntries(
            fields.filter((name) => publishes(options?.projection, name)).map((name) => [name, 1]),
          ),
          relators: narrowRelators(options?.relators, new Set(fields)),
        }),
  };
  return meta === undefined ? new Serializer<Row>(type, shaped) : new MetaSerializer(type, shaped, meta);
}

/** Request-derived top-level members merged into a collection document. */
export interface CollectionExtras {
  links?: PaginationLinks;
  /** The document's top-level `meta`. */
  meta?: Record<string, unknown>;
}

/**
 * Raises the `jsonapi` member to {@link JSON_API_VERSION}, keeping whatever else ts-japi put there.
 *
 * Typed over a document, not a {@link Row}: a document carries no `id` of its own, unlike the row serialized into it.
 */
function stamped(doc: Record<string, unknown>): Record<string, unknown> {
  const existing = (doc.jsonapi ?? {}) as Record<string, unknown>;
  return { ...doc, jsonapi: { ...existing, version: JSON_API_VERSION } };
}

/**
 * Drops from `included` every resource of a loaded type that its loader did not answer.
 *
 * A loaded relationship hands the serializer the identifier its parent row carried whenever the loader
 * answered no row for it, so that the linkage stays. That identifier is not a resource, and a document
 * carrying it under `included` would publish a resource object with no attributes.
 */
function includedAsLoaded(
  document: Partial<DataDocument<Record<string, unknown>>>,
  loaded: LoadedRows | undefined,
): Partial<DataDocument<Record<string, unknown>>> {
  if (loaded === undefined || document.included === undefined) return document;
  return {
    ...document,
    included: document.included.filter((resource) => loaded.get(resource.type)?.has(resource.id) ?? true),
  };
}

/** The `type` and `id` pair a resource object is identified by. */
const identity = (resource: { type: string; id: string }): string => JSON.stringify([resource.type, resource.id]);

/**
 * Drops from `included` every resource already present as primary data. A compound document carries one resource
 * object per type and id, and a client indexing both members by that pair reads the second as a conflict.
 */
function withoutPrimary(
  document: Partial<DataDocument<Record<string, unknown>>>,
): Partial<DataDocument<Record<string, unknown>>> {
  if (document.included === undefined || document.data == null) return document;
  const data = Array.isArray(document.data) ? document.data : [document.data];
  const primary = new Set(data.map(identity));
  return { ...document, included: document.included.filter((resource) => !primary.has(identity(resource))) };
}

/**
 * Serializes one row into a single-resource document.
 *
 * @param data - the row to serialize; its `id` member becomes the resource id
 * @param loaded - what this document's relationship loaders answered, which decides its `included`
 */
export async function serializeResource(
  serializer: ResourceSerializer,
  data: Row,
  loaded?: LoadedRows,
): Promise<Record<string, unknown>> {
  return stamped(withoutPrimary(includedAsLoaded(await serializer.serialize(data), loaded)));
}

/** Serializes a list of rows into a collection document, merging in the pagination `links` and `meta`. */
export async function serializeCollection(
  serializer: ResourceSerializer,
  items: Row[],
  extras: CollectionExtras = {},
  loaded?: LoadedRows,
): Promise<Record<string, unknown>> {
  return {
    ...stamped(withoutPrimary(includedAsLoaded(await serializer.serialize(items), loaded))),
    ...(extras.links ? { links: extras.links } : {}),
    ...(extras.meta ? { meta: extras.meta } : {}),
  };
}
