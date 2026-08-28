import { Relator, Serializer, type SerializerOptions } from 'ts-japi';

/** A ts-japi serializer over rows shaped as string-keyed records. */
export type ResourceSerializer = Serializer<Record<string, unknown>>;

type SerializerConfig = Partial<SerializerOptions<Record<string, unknown>>>;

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
 * MIXED one as neither: `{a:1,b:0}` emits both `a` and `b` (measured 2026-08-28). A `0` is answered
 * `false` here regardless, so the projection built below is only ever a whitelist.
 *
 * An EMPTY projection emits no attribute at all in that version (measured 2026-08-28), so it is a
 * whitelist of nothing rather than a blacklist of nothing - which is why the blacklist reading below
 * requires the projection to list something.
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

/**
 * A ts-japi serializer for a resource `type`, narrowed to the request's sparse fieldset and traversing
 * the relationship paths it asked to include - both halves of a resource's fields, since the standard
 * calls attributes and relationships alike its fields.
 *
 * The shape is applied by CONSTRUCTING the serializer, never by handing options to `serialize()`: in
 * ts-japi 1.12.3 a narrower projection passed there leaves the constructed one in force and narrows
 * nothing (measured 2026-08-28).
 *
 * Build the related types' serializers from this same `requested`. A relator carries its own serializer
 * and nothing here can narrow one built without the fieldset, so `fields[TYPE]` reaches an `included`
 * resource only when its serializer was built here too.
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
