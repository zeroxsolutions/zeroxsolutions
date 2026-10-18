import { z } from 'zod';
import type { ZodType } from 'zod';
import type {
  ClientFieldsets,
  ClientInclude,
  FilterableOf,
  ShorthandPathOf,
  ShorthandValueOf,
  SortableOf,
} from './client-query.js';
import {
  type GuardedCollectionQuery,
  type PermittedCollectionQuery,
  type PermittedResourceQuery,
} from './collection-query.js';
import { QueryNotPermitted } from './query-error.js';
import {
  computedNames,
  DEFAULT_LIMIT,
  DEFAULT_MAX_LIMIT,
  type CollectionQueryPermits,
  type DeclaredFilter,
  type FilterableField,
  type ResourceQueryPermits,
} from './query-permits.js';
import { parseCollectionQuery, parseResourceQuery } from './query-parser.js';

/** A query string carries text, so every declared parameter is an optional string. */
const param = (description: string): z.ZodOptional<z.ZodString> => z.string().optional().describe(description);

/** A comma-separated list of `T`; only its first item is checked, since a template literal cannot repeat. */
type CommaList<T extends string> = T | `${T},${string}`;
/** The long form's keys, spelled as patterns because their labels are positional; none where nothing is filterable. */
type LongFormKey<P> = [keyof FilterableOf<P>] extends [never]
  ? never
  :
      | `filter[${string}][condition][${'path' | 'operator' | 'memberOf'}]`
      | `filter[${string}][condition][value]`
      | `filter[${string}][condition][value][${string}]`
      | `filter[${string}][group][${'conjunction' | 'memberOf'}]`;
type FieldsetKeys<P> = {
  [T in keyof ClientFieldsets<P> & string as `fields[${T}]`]?:
    | ''
    | CommaList<NonNullable<ClientFieldsets<P>[T]>[number]>;
};

/** What a read-one's query string may carry: the two document families, one key per permitted type. */
export type ResourceQueryInput<P> = FieldsetKeys<P> & { include?: CommaList<ClientInclude<P>> };

/** What a collection's query string may carry, one key per permitted name. */
export type CollectionQueryInput<P> = ResourceQueryInput<P> & {
  'page[offset]'?: string;
  'page[limit]'?: string;
  sort?: CommaList<SortableOf<P> | `-${SortableOf<P>}`>;
} & { [F in ShorthandPathOf<P> as `filter[${F}]`]?: ShorthandValueOf<P, F> } & { [K in LongFormKey<P>]?: string };

/**
 * The JSON Schema the document shows for a parameter the wire still carries as text. The runtime keeps a string, so
 * the guard reads each value once and answers `QueryNotPermitted`: a typed parameter would read a value before the
 * guard, refuse it with a `ZodError`, and hand a piped type its own output to read again.
 */
function documentedAs(schema: ZodType): Record<string, unknown> {
  const shown: Record<string, unknown> = { ...z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) };
  delete shown['$schema'];
  return shown;
}

/** A comma-separated list whose items the document enumerates. */
function commaList(names: readonly string[], description: string): z.ZodOptional<z.ZodString> {
  return param(description).meta({
    param: { style: 'form', explode: false },
    type: 'array',
    items: { type: 'string', enum: [...names] },
  });
}

/** The two document-shaping families, declared once so a collection and a read-one advertise the same parameter. */
function documentShapeParams(permits: ResourceQueryPermits): Record<string, z.ZodOptional<z.ZodString>> {
  const shape: Record<string, z.ZodOptional<z.ZodString>> = {};

  const computed = permits.computed ?? {};
  for (const type of new Set([...Object.keys(permits.fields ?? {}), ...Object.keys(computed)])) {
    const names = [...(permits.fields?.[type] ?? []), ...computedNames(computed[type])];
    shape[`fields[${type}]`] = commaList(
      names,
      `Comma-separated fields of \`${type}\` to return; every permitted one where this is omitted.`,
    );
  }

  const include = permits.include ?? [];
  if (include.length > 0) {
    shape['include'] = commaList(include, 'Comma-separated relationship paths to compound into `included`.');
  }

  return shape;
}

/** A permit list whose every filter `permitsFor` declared, so no hand-typed name reaches a schema. */
type DeclaredFilters = { readonly filterable?: Readonly<Record<string, DeclaredFilter | undefined>> };

/**
 * Declares the query parameters a list endpoint accepts, off the same permit-list that guards it - so the document a
 * client reads and the permit-list the server enforces cannot disagree about what is permitted. A family the
 * permit-list omits gets no parameter: an endpoint that permits no sorting does not advertise `sort`.
 *
 * Its input is the wire and its output is the guarded query, because it pipes through `collectionQueryParser(permits)`:
 * a route hands this to `request.query` and reads a typed `GuardedCollectionQuery` back, so there is no second call to
 * remember and no way to read the query while skipping the permit-list.
 *
 * Its declared input names one key per permitted name, so a client typed off the route writes only those. At runtime
 * the input is still a loose map of strings: `renderCollectionQuery` writes the long form under positional labels
 * (`filter[f0][condition][path]`, `f1`, ...), and a strict object drops what it does not name - which for `filter`
 * means every row instead of the matching ones. The input type spells those labels as pattern keys.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6)
 */
export function collectionQuerySchema<
  const P extends CollectionQueryPermits & { filterItem: ZodType } & DeclaredFilters,
>(
  permits: P,
): z.ZodPipe<
  z.ZodType<CollectionQueryInput<P>, CollectionQueryInput<P>>,
  z.ZodTransform<PermittedCollectionQuery<ReturnType<P['filterItem']['parse']>, P>, CollectionQueryInput<P>>
>;
export function collectionQuerySchema<
  const P extends CollectionQueryPermits & DeclaredFilters = CollectionQueryPermits & DeclaredFilters,
>(
  permits?: P,
): z.ZodPipe<
  z.ZodType<CollectionQueryInput<P>, CollectionQueryInput<P>>,
  z.ZodTransform<PermittedCollectionQuery<unknown, P>, CollectionQueryInput<P>>
>;
export function collectionQuerySchema(
  permits: CollectionQueryPermits = {},
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodOptional<z.ZodString>>, z.core.$loose>,
  z.ZodTransform<GuardedCollectionQuery<unknown>, Record<string, string | undefined>>
> {
  const { defaultLimit = DEFAULT_LIMIT, maxLimit = DEFAULT_MAX_LIMIT } = permits;
  const shape: Record<string, z.ZodOptional<z.ZodString>> = {
    'page[offset]': param('Zero-based record offset.').meta(documentedAs(z.number().int().min(0))),
    'page[limit]': param(`Page size (1-${maxLimit}, default ${defaultLimit}).`).meta(
      documentedAs(z.number().int().min(1).max(maxLimit)),
    ),
  };

  const sortable = permits.sortable ?? [];
  if (sortable.length > 0) {
    shape['sort'] = commaList(
      sortable.flatMap((name) => [name, `-${name}`]),
      'Comma-separated sort fields; a leading `-` sorts descending.',
    );
  }

  const filterable = Object.entries(permits.filterable ?? {}).filter(
    (entry): entry is [string, FilterableField] => entry[1] !== undefined,
  );
  for (const [path, declared] of filterable) {
    const listed = declared.operators.includes('in');
    if (!listed && !declared.operators.includes('equals')) continue;
    const value = declared.type === undefined ? { type: 'string' } : documentedAs(declared.type);
    shape[`filter[${path}]`] = listed
      ? param(`\`${path}\` equals this value, or is one of a comma-separated list.`).meta({
          param: { style: 'form', explode: false },
          type: 'array',
          items: value,
        })
      : param(`\`${path}\` equals this value.`).meta(value);
  }
  if (filterable.length > 0) {
    const condition = z.object({
      path: z.enum(filterable.map(([path]) => path) as [string, ...string[]]),
      operator: z.enum([...new Set(filterable.flatMap(([, { operators }]) => operators))] as [string, ...string[]]),
      value: z.unknown().optional(),
      memberOf: z.string().optional(),
    });
    const group = z.object({ conjunction: z.enum(['and', 'or']), memberOf: z.string().optional() });
    shape['filter'] = param(
      'Labelled conditions and groups: `filter[<label>][condition][path|operator|value|memberOf]`, ' +
        '`filter[<label>][group][conjunction|memberOf]`. Operators per path: ' +
        filterable.map(([field, { operators }]) => `\`${field}\` (${operators.join(', ')})`).join(', ') +
        '.',
    ).meta({
      param: { style: 'deepObject', explode: true },
      ...documentedAs(z.record(z.string(), z.union([z.object({ condition }), z.object({ group })]))),
    });
  }

  Object.assign(shape, documentShapeParams(permits));

  return z.looseObject(shape).transform((raw) => parseCollectionQuery(raw, permits));
}

/**
 * Declares the query parameters a read-one endpoint accepts, off the same permit-list that guards it. A single
 * resource has no page to walk and no ordering over one row, so what is left is the two families that shape the
 * DOCUMENT - and they are the same two a collection permits, spelled the same way.
 *
 * Every other parameter is refused BY NAME rather than by a strict object, so an endpoint answers one refusal type: a
 * strict breach is a `ZodError` a client reads as a shape complaint, where this carries the parameter and a code.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing, so the route accepts no
 *   parameter at all
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6)
 */
export function resourceQuerySchema<const P extends ResourceQueryPermits = ResourceQueryPermits>(
  permits?: P,
): z.ZodPipe<
  z.ZodType<ResourceQueryInput<P>, ResourceQueryInput<P>>,
  z.ZodTransform<PermittedResourceQuery<P>, ResourceQueryInput<P>>
>;
export function resourceQuerySchema(
  permits?: ResourceQueryPermits,
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodOptional<z.ZodString>>, z.core.$loose>,
  z.ZodTransform<PermittedResourceQuery<ResourceQueryPermits>, Record<string, string | undefined>>
> {
  const shape = documentShapeParams(permits ?? {});

  return z.looseObject(shape).transform((raw): PermittedResourceQuery<ResourceQueryPermits> => {
    const undeclared = Object.keys(raw).find((name) => shape[name] === undefined);
    if (undeclared !== undefined) {
      throw new QueryNotPermitted(undeclared, `The query parameter "${undeclared}" cannot be processed.`);
    }
    return parseResourceQuery(raw as Record<string, string | undefined>, permits);
  });
}
