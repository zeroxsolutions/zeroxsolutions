import { z, type ZodObject, type ZodType } from 'zod';
import type { AttributePath, AttributeValue } from './attribute-path.js';
import type { DeclaredFilter, FilterableField } from './query-permits.js';

/** Steps past the wrappers that change presence, not type. */
function unwrap(schema: ZodType): ZodType {
  let current = schema;
  for (;;) {
    const type = current.def.type;
    if (type === 'optional' || type === 'nullable' || type === 'default' || type === 'readonly') {
      current = (current as unknown as { unwrap(): ZodType }).unwrap();
      continue;
    }
    if (type === 'array') {
      current = (current as z.ZodArray<ZodType>).element;
      continue;
    }
    return current;
  }
}

/** One member of an object, or of every option of a union, which is what a discriminant is. */
function member(schema: ZodType, name: string, path: string): ZodType {
  const current = unwrap(schema);
  if (current instanceof z.ZodObject) {
    const found = current.shape[name] as ZodType | undefined;
    if (found === undefined) throw new Error(`"${path}" names no attribute of the schema.`);
    return found;
  }
  if (current instanceof z.ZodUnion) {
    const options = (current.options as readonly ZodType[]).map((option) => unwrap(member(option, name, path)));
    const literals = options.flatMap((option) => (option instanceof z.ZodLiteral ? [...option.values] : [null]));
    return literals.every((value): value is string => typeof value === 'string')
      ? z.enum(literals as [string, ...string[]])
      : z.union(options as [ZodType, ZodType, ...ZodType[]]);
  }
  throw new Error(`"${path}" steps into a value that has no members.`);
}

/** The type at a dotted path, read by walking the schema itself. */
function schemaAt(schema: ZodObject, path: string): ZodType {
  return unwrap(path.split('.').reduce<ZodType>((current, name) => member(current, name, path), schema));
}

/** Whether no wire text can satisfy the schema: an object, or a union whose every option is one. */
function holdsMembers(schema: ZodType): boolean {
  const current = unwrap(schema);
  if (current instanceof z.ZodObject) return true;
  if (current instanceof z.ZodUnion) return (current.options as readonly ZodType[]).every(holdsMembers);
  return false;
}

/**
 * The type at a path a filter or an order may name, which is a value text can spell.
 *
 * @throws Error on a path the schema does not hold, or one that lands on an object
 */
function leafAt(schema: ZodObject, path: string): ZodType {
  const leaf = schemaAt(schema, path);
  if (holdsMembers(leaf)) throw new Error(`"${path}" names an object, which no filter value or order can compare.`);
  return leaf;
}

/** Decimal digits only: `z.coerce.number` alone also reads `0x10` and `1e3`. */
const decimal = /^-?\d+(\.\d+)?$/;
const numberText = z.string().trim().regex(decimal).pipe(z.coerce.number());
const booleanText = z.enum(['true', 'false']).transform((word) => word === 'true');

/** Reads a literal's own value from its text, so `z.literal(5)` takes `'5'`. */
function literalText(value: z.core.util.Literal): ZodType {
  if (typeof value === 'number') return numberText.pipe(z.literal(value));
  if (typeof value === 'boolean') return booleanText.pipe(z.literal(value));
  return z.literal(value);
}

/** One schema as itself, several as their union: `z.union` takes no fewer than two. */
function anyOf(options: readonly ZodType[]): ZodType {
  return options.length === 1 ? (options[0] as ZodType) : z.union(options as [ZodType, ZodType, ...ZodType[]]);
}

/** The leaf types no query-string text can be read into. */
const UNSPELLABLE = new Set([
  'date',
  'bigint',
  'symbol',
  'undefined',
  'null',
  'void',
  'never',
  'nan',
  'map',
  'set',
  'file',
]);

/** Whether text can spell a value the schema holds: a union needs one option that can. */
function readsText(schema: ZodType): boolean {
  const leaf = unwrap(schema);
  if (leaf instanceof z.ZodUnion) return (leaf.options as readonly ZodType[]).some(readsText);
  return !UNSPELLABLE.has(leaf.def.type);
}

/**
 * The schema a query-string value is read through: the wire is text, and the attribute's own type decides it.
 *
 * @throws Error on a leaf no text can spell, such as a date or a bigint, which no filter value could ever match
 */
function wireType(schema: ZodType, path: string): ZodType {
  if (!readsText(schema)) throw new Error(`"${path}" holds a value no query-string text can spell.`);
  const leaf = unwrap(schema);
  switch (leaf.def.type) {
    case 'number':
      return numberText.pipe(leaf as z.ZodNumber);
    case 'boolean':
      return booleanText.pipe(leaf as z.ZodBoolean);
    case 'literal':
      return anyOf([...(leaf as z.ZodLiteral).values].map(literalText));
    case 'union':
      return anyOf(
        ((leaf as z.ZodUnion).options as readonly ZodType[]).filter(readsText).map((option) => wireType(option, path)),
      );
    default:
      return leaf;
  }
}

type SortEntry<P extends string> = P | { path: P; requires: readonly P[] };
type SortName<E> = E extends { path: infer P extends string } ? P : E & string;

/**
 * The text the wire carries for a value at a path: an enum's own literals, any text for every other type. A brand is
 * what the read gives a value, never what a client sends, so a branded string takes plain text.
 */
type WireText<V> = V extends z.core.$brand<PropertyKey> ? string : V extends string ? V : string;

/** One filter entry keyed by its path, its `type` reading wire text into the value that attribute holds. */
type PathFilter<T, P extends string, Op extends string> = {
  [K in P]: DeclaredFilter<Op> & { type: ZodType<AttributeValue<T, P>, WireText<AttributeValue<T, P>>> };
};

/** One relationship filter keyed by its name, its `type` reading the id of what it points at. */
type RelationshipFilter<N extends string, Op extends string> = {
  [K in N]: DeclaredFilter<Op> & { type: ZodType<string, string> };
};

/** The sort names and their requirements, spread beside the rest of a permit list. */
interface PathSort<T, Name extends string, D extends number> {
  sortable: Name[];
  sortRequires: Partial<Record<Name, readonly AttributePath<T, D>[]>>;
}

/**
 * The families `permitsFor` declares over the attributes `T`, each name a path into them of at most `D` segments, and
 * over the relationships `Rel`, each name one of its keys.
 */
export interface AttributePermits<
  T,
  Rel extends Readonly<Record<string, unknown>> = Record<never, never>,
  D extends number = 3,
> {
  /**
   * One filterable path with the operators it grants. `requires` names the filter paths that must stand beside it in
   * the same `and` group.
   */
  filter<const P extends AttributePath<T, D>, const Op extends string>(
    path: P,
    operators: readonly Op[],
    options?: { requires?: readonly AttributePath<T, D>[] },
  ): PathFilter<T, P, Op>;
  /**
   * One relationship filterable by the id of what it points at, which is the only field a relationship filter reads.
   * `type` reads that id off the wire, so a client filters with the linkage it read back (a TypeID codec) and the
   * guarded value is the id the service holds; omitted, the id is any text.
   */
  relationship<const N extends keyof Rel & string, const Op extends 'equals' | 'in'>(
    name: N,
    operators: readonly Op[],
    options?: { type?: ZodType<string, string> },
  ): RelationshipFilter<N, Op>;
  /** The sortable paths, in order; an entry with `requires` names the filter paths that order needs in the root group. */
  sort<const E extends SortEntry<AttributePath<T, D>>>(entries: readonly E[]): PathSort<T, SortName<E>, D>;
}

/**
 * Declares a permit list's path-keyed families off the attributes a document publishes, so every name it grants is a
 * path the client reads back and every filter value is one that attribute holds. It declares relationship filters too,
 * off the resource's own `relationships` map (`permitsFor(resource.attributes, { relationships: resource.relationships })`),
 * so a relationship filter names a relationship the document publishes. Only what this answers compiles as a
 * `collectionQuerySchema` filter.
 *
 * `depth` is how many segments a path may run to, three unless it is given. It is read by the type checker alone: the
 * schema walk at declaration takes a path of any length.
 *
 * @throws Error at declaration on a path, or a required path, that the schema does not hold or that lands on an object,
 *   on a filter path whose value no query-string text can spell (a date, a bigint), or on a relationship name the
 *   `relationships` map does not hold, before any request reaches it
 */
export function permitsFor<
  S extends ZodObject,
  const Rel extends Readonly<Record<string, unknown>> = Record<never, never>,
  const D extends number = 3,
>(schema: S, options: { relationships?: Rel; depth?: D } = {}): AttributePermits<z.output<S>, Rel, D> {
  type T = z.output<S>;
  return {
    filter<const P extends AttributePath<T, D>, const Op extends string>(
      path: P,
      operators: readonly Op[],
      options: { requires?: readonly AttributePath<T, D>[] } = {},
    ): PathFilter<T, P, Op> {
      const entry: FilterableField<Op> = { operators, type: wireType(leafAt(schema, path), path) };
      if (options.requires !== undefined) {
        for (const required of options.requires) leafAt(schema, required);
        entry.requires = options.requires;
      }
      return { [path]: entry } as PathFilter<T, P, Op>;
    },
    relationship<const N extends keyof Rel & string, const Op extends 'equals' | 'in'>(
      name: N,
      operators: readonly Op[],
      { type = z.string() }: { type?: ZodType<string, string> } = {},
    ): RelationshipFilter<N, Op> {
      if (!Object.hasOwn(options.relationships ?? {}, name)) {
        throw new Error(`"${name}" names no relationship of the resource.`);
      }
      const entry: FilterableField<Op> = { operators, type };
      return { [name]: entry } as RelationshipFilter<N, Op>;
    },
    sort<const E extends SortEntry<AttributePath<T, D>>>(entries: readonly E[]): PathSort<T, SortName<E>, D> {
      const sortable: string[] = [];
      const sortRequires: Record<string, readonly string[]> = {};
      for (const entry of entries) {
        const path = typeof entry === 'string' ? entry : entry.path;
        leafAt(schema, path);
        sortable.push(path);
        if (typeof entry === 'string') continue;
        for (const required of entry.requires) leafAt(schema, required);
        sortRequires[path] = entry.requires;
      }
      return { sortable, sortRequires } as PathSort<T, SortName<E>, D>;
    },
  };
}
