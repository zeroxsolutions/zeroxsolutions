import { Relator, Serializer, type SerializerOptions } from 'ts-japi';

/** A ts-japi serializer over rows shaped as string-keyed records. */
export type ResourceSerializer = Serializer<Record<string, unknown>>;

type SerializerConfig = Partial<SerializerOptions<Record<string, unknown>>>;

/**
 * The half of a parsed list query that shapes the response document, so a caller passes
 * `@zeroxsolutions/query`'s parse result straight through - these are its member names, not a
 * translation of them. Structural on purpose: the dependency would be one-way and for two keys.
 */
export interface RequestedDocumentShape {
  /** Sparse fieldsets keyed by resource type. A type absent here is unrestricted. */
  fields?: Readonly<Record<string, readonly string[]>>;
  /** Relationship paths to include. Absent means a flat document. */
  include?: readonly string[];
}

/**
 * Whether the static projection publishes `name`.
 *
 * ts-japi reads a projection of `1`s as a whitelist and one of `0`s as a blacklist, and a MIXED one
 * as neither - measured, `{a:1,b:0}` emits `b`. So a `0` is read as hidden in either mode, and the
 * narrowed projection built below is only ever a whitelist.
 */
function publishes(projection: SerializerConfig['projection'], name: string): boolean {
  if (projection == null) return true;
  if (projection[name] === 0) return false;
  return projection[name] === 1 || Object.values(projection).every((value) => value !== 1);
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

/**
 * Builds a ts-japi serializer for a resource `type`, shaped by what the request asked for: narrowed
 * to its sparse fieldset, and traversing the relationship paths it wants included.
 *
 * A fieldset narrows BOTH halves of a resource's fields, per the standard: "A resource object's
 * attributes and its relationships are collectively called its fields."
 *
 * The shape is applied by CONSTRUCTING the serializer, never by passing options to `serialize()`:
 * that merge is deep, so a subset handed to a serializer already holding a wider set unions with it
 * and widens instead of narrowing (measured against ts-japi 1.12.3).
 *
 * **Build the related types' serializers from the same `requested`.** A relator carries its own
 * serializer, and this cannot narrow one built without the fieldset - so `fields[TYPE]` restricts an
 * `included` resource of that type only if its serializer was built here too. Forget it and the
 * request is answered with fields it asked to be spared, which is what the standard's MUST NOT
 * forbids and what nothing else here reports.
 *
 * @param type - the resource type (e.g. `'students'`)
 * @param options - ts-japi serializer options (projection, relators, linkers, metaizers, ...)
 * @param requested - the document-shaping half of a parsed JSON:API query
 */
export function createSerializer(
  type: string,
  options?: SerializerConfig,
  requested?: RequestedDocumentShape,
): ResourceSerializer {
  const fields = requested?.fields?.[type];
  const include = requested?.include;

  return new Serializer<Record<string, unknown>>(type, {
    ...options,
    // `include` supersedes ts-japi's deprecated `depth`, and takes the flat path list as it stands.
    ...(include === undefined ? {} : { include: [...include] }),
    ...(fields === undefined
      ? {}
      : {
          projection: Object.fromEntries(
            fields.filter((name) => publishes(options?.projection, name)).map((name) => [name, 1]),
          ),
          relators: narrowRelators(options?.relators, new Set(fields)),
        }),
  });
}
