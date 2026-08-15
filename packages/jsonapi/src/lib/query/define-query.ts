import type { ZodType } from 'zod';
import { parseFields } from './fields.js';
import {
  parseFilterTree,
  type FilterTree,
  type FilterTreeBounds,
  type FilterTreeGroup,
  type RawFilterCondition,
} from './filter.js';
import { parseInclude } from './include.js';
import { parsePagination, type PaginationOptions } from './pagination.js';
import { MalformedQueryParam, unprocessableQueryParams } from './query-params.js';
import { parseSort, type SortField } from './sort.js';

/** What a client may ask of one attribute. */
export interface FilterableField<Op extends string = string> {
  /**
   * Operators permitted here. Per-operator rather than per-field, because they differ in what they
   * leak: `equals` on a code answers one guess, `contains` answers a prefix at a time.
   */
  operators: readonly Op[];
  /** The type this field holds. Query-string values are text until this reads them. */
  type?: ZodType;
}

/**
 * What a client may address on a list endpoint.
 *
 * Every list is a permit-list, and an OMITTED list permits nothing. That inversion is the point: a
 * column added to a table later is refused until someone lists it, rather than exposed until someone
 * hides it. Sorting is included - paging a hidden column's order reveals it without reading the field.
 *
 * `Field` and `Op` default to `string`, which checks nothing. **Bind them**: pass the row's key union
 * so dropping a column turns every list naming it red, and the executor's operator union so a typo is
 * a compile error rather than a `400` nobody sees until a client sends that filter. They are type
 * parameters and not a fixed vocabulary because this package still names no operator - the executor
 * does, and a permit-list that hardcoded one executor's verbs could not describe another's.
 *
 * @example
 * ```ts
 * const spec: JsonApiQuerySpec<typeof filterValueSchema, keyof ClassRow & string, FilterOperator> = {
 *   sortable: ['name'], filterable: { name: { operators: ['equals', 'contains'] } },
 * };
 * ```
 */
export interface JsonApiQuerySpec<
  FilterItem extends ZodType = ZodType,
  Field extends string = string,
  Op extends string = string,
> extends PaginationOptions,
    FilterTreeBounds {
  /** Attribute names a client may sort by. */
  sortable?: readonly Field[];
  /** Attributes a client may filter, each with the operators it permits. */
  filterable?: Readonly<Partial<Record<Field, FilterableField<Op>>>>;
  /**
   * Schema every condition must satisfy - pass the executor's filter vocabulary (the house
   * `filterValueSchema`, or your own). This package never names an operator: the vocabulary belongs
   * to whoever executes the filter, and the standard leaves `filter` semantics undefined on purpose.
   */
  filterItem?: FilterItem;
  /** Field names a client may request per resource type via `fields[TYPE]`. */
  fields?: Readonly<Record<string, readonly string[]>>;
  /** Relationship paths a client may `include`. Each included resource is its own authorization decision. */
  include?: readonly string[];
}

/** A parsed query, narrowed to what the declaration permits. */
export interface GuardedJsonApiQuery<FilterItem> {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<FilterItem>[];
  fields: Record<string, string[]>;
  include: string[];
}

/** Parses a raw query-string map, refusing anything the declaration does not permit. */
export interface JsonApiQueryParser<FilterItem> {
  parse(raw: Record<string, string | undefined>): GuardedJsonApiQuery<FilterItem>;
}

/**
 * A query asking for something the permit-list does not name. Plain and typed, like its neighbour
 * {@link MalformedQueryParam}: the transport that catches it decides the status and the wire `code`,
 * so these families are usable under any error shape rather than only a JSON:API document.
 */
export class QueryNotPermitted extends Error {
  constructor(
    readonly parameter: string,
    message: string,
  ) {
    super(message);
    this.name = 'QueryNotPermitted';
  }
}

const badRequest = (parameter: string, detail: string) => new QueryNotPermitted(parameter, detail);

const isGroup = <Leaf>(node: FilterTree<Leaf>): node is FilterTreeGroup<Leaf> =>
  typeof node === 'object' && node !== null && 'conjunction' in node;

/**
 * Reads a value in the type its field was declared to hold, member by member - `in` carries a list
 * and `between` a pair, and comparing a number against its text is the defect this prevents.
 */
function typeValue(type: ZodType | undefined, value: unknown, field: string): unknown {
  if (type === undefined || value === undefined) return value;
  const read = (member: unknown): unknown => {
    const result = type.safeParse(member);
    if (!result.success) {
      throw badRequest('filter', `"${String(member)}" is not a valid value for "${field}".`);
    }
    return result.data;
  };
  if (Array.isArray(value)) return value.map(read);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, member]) => [key, read(member)]));
  }
  return read(value);
}

/**
 * Builds a query parser bound to a permit-list, so an unlisted field, operator, type or relationship
 * is refused with a `400` before the code that would execute it runs.
 *
 * This is the wire half of the guard and does not replace the persistence half: a repository that
 * builds SQL still refuses what it cannot resolve, because it cannot see who its caller is.
 *
 * @param spec - what this endpoint permits; an omitted list permits nothing
 * @throws {@link QueryNotPermitted} from the returned `parse`, on anything outside the permit-list
 */
export function defineJsonApiQuery<FilterItem extends ZodType>(
  spec: JsonApiQuerySpec<FilterItem> & { filterItem: FilterItem },
): JsonApiQueryParser<ReturnType<FilterItem['parse']>>;
export function defineJsonApiQuery(spec?: JsonApiQuerySpec): JsonApiQueryParser<unknown>;
export function defineJsonApiQuery(spec: JsonApiQuerySpec = {}): JsonApiQueryParser<unknown> {
  const sortable = spec.sortable ?? [];
  const filterable = spec.filterable ?? {};
  const fields = spec.fields ?? {};
  const include = spec.include ?? [];

  const guardCondition = (condition: RawFilterCondition): unknown => {
    const declared = filterable[condition.field];
    if (!declared) {
      throw badRequest('filter', `Filtering by "${condition.field}" is not supported.`);
    }
    if (!declared.operators.includes(condition.operator)) {
      throw badRequest(
        'filter',
        `Operator "${condition.operator}" is not supported on "${condition.field}".`,
      );
    }
    const typed = {
      ...condition,
      value: typeValue(declared.type, condition.value, condition.field),
    };
    // `isNull` and its kind carry no value; dropping the key keeps a discriminated union parseable.
    if (typed.value === undefined) delete (typed as { value?: unknown }).value;
    return spec.filterItem ? (spec.filterItem.parse(typed) as unknown) : typed;
  };

  const guardTree = (nodes: FilterTree<RawFilterCondition>[]): FilterTree<unknown>[] =>
    nodes.map((node) =>
      isGroup(node)
        ? { conjunction: node.conjunction, children: guardTree(node.children) }
        : guardCondition(node),
    );

  return {
    parse(raw) {
      const unprocessable = unprocessableQueryParams(Object.keys(raw));
      if (unprocessable.length > 0) {
        // The standard makes this a MUST: an ignored parameter answers a different question from the
        // one asked, and a typo in `filter` reads as "no filter" - every row rather than none.
        const [first] = unprocessable as [string];
        throw badRequest(first, `The query parameter "${first}" cannot be processed.`);
      }

      const { offset, limit } = parsePagination(raw, spec);

      const sort = parseSort(raw['sort']);
      for (const order of sort) {
        if (!sortable.includes(order.field)) {
          throw badRequest('sort', `Sorting by "${order.field}" is not supported.`);
        }
      }

      let filter: FilterTree<unknown>[];
      try {
        filter = guardTree(parseFilterTree(raw, spec));
      } catch (error) {
        if (error instanceof MalformedQueryParam) {
          throw badRequest(error.parameter, error.message);
        }
        if (error instanceof QueryNotPermitted) throw error;
        throw badRequest('filter', 'The `filter` parameter could not be read.');
      }

      const requestedFields = parseFields(raw);
      for (const [type, names] of Object.entries(requestedFields)) {
        const permitted = fields[type];
        if (!permitted) {
          throw badRequest(`fields[${type}]`, `Sparse fieldsets are not supported for "${type}".`);
        }
        for (const name of names) {
          if (!permitted.includes(name)) {
            throw badRequest(`fields[${type}]`, `"${name}" is not a field of "${type}".`);
          }
        }
      }

      const requestedInclude = parseInclude(raw['include']);
      for (const path of requestedInclude) {
        if (!include.includes(path)) {
          throw badRequest('include', `Including "${path}" is not supported.`);
        }
      }

      return { offset, limit, sort, filter, fields: requestedFields, include: requestedInclude };
    },
  };
}
