import type { ZodType } from 'zod';
import { BASE_ERROR_CODES } from '../errors/error-registry.js';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { parseFields } from './fields.js';
import { parseFilter } from './filter.js';
import { parseInclude } from './include.js';
import { parsePagination, type PaginationOptions } from './pagination.js';
import { parseSort, type SortField } from './sort.js';

/**
 * What a client may address on a list endpoint.
 *
 * Every list is a permit-list, and an OMITTED list permits nothing. That inversion is the point: the
 * `parse*` functions are syntax only, so wiring them straight to a finder lets a caller sort by, filter
 * on, or `include` anything the storage happens to hold. Sorting alone is enough - paging a hidden
 * column's order reveals it without ever reading the field.
 */
export interface JsonApiQuerySpec<FilterItem extends ZodType = ZodType> extends PaginationOptions {
  /** Attribute names a client may sort by. */
  sortable?: readonly string[];
  /**
   * Operators permitted per attribute. Per-operator rather than per-field, because the operators differ
   * in what they leak: `equals` on a code answers one guess, `contains` answers a prefix at a time.
   */
  filterable?: Readonly<Record<string, readonly string[]>>;
  /**
   * Schema every decoded `filter` item must satisfy - pass the product's filter vocabulary (the house
   * `filterValueSchema`, or your own). This package never names an operator: the vocabulary belongs to
   * whoever executes the filter, and JSON:API leaves `filter` semantics undefined on purpose.
   */
  filterItem?: FilterItem;
  /** Field names a client may request per resource type via `fields[TYPE]`. */
  fields?: Readonly<Record<string, readonly string[]>>;
  /** Relationship paths a client may `include`. Each included resource is a separate authorization decision. */
  include?: readonly string[];
}

/** A parsed query, narrowed to what the spec permits. */
export interface GuardedJsonApiQuery<FilterItem> {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterItem[];
  fields: Record<string, string[]>;
  include: string[];
}

/** Parses a raw query-string map, refusing anything the spec does not permit. */
export interface JsonApiQueryParser<FilterItem> {
  parse(raw: Record<string, string | undefined>): GuardedJsonApiQuery<FilterItem>;
}

const badRequest = (parameter: string, detail: string) =>
  new JsonApiError({
    ...BASE_ERROR_CODES.BAD_REQUEST,
    code: 'jsonapi.query.not_permitted',
    detail,
    source: { parameter },
  });

/** A decoded `filter` item, before the caller's own schema has had a say. */
interface FilterShape {
  field: string;
  operator: string;
}

function assertFilterShape(item: unknown): asserts item is FilterShape {
  const shape = item as Partial<FilterShape> | null;
  if (!shape || typeof shape.field !== 'string' || typeof shape.operator !== 'string') {
    throw badRequest('filter', 'Each `filter` item must carry a `field` and an `operator`.');
  }
}

/**
 * Builds a query parser bound to a permit-list, so an unlisted field, operator, type or relationship is
 * refused with a `400` instead of reaching the code that executes it.
 *
 * This is the wire half of the guard and does not replace the persistence half: a repository that builds
 * SQL still refuses what it can build, because it cannot see who its caller is.
 *
 * @param spec - what this endpoint permits; an omitted list permits nothing
 * @throws {@link JsonApiError} `400` from the returned `parse`, on any value outside the permit-list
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

  return {
    parse(raw) {
      const { offset, limit } = parsePagination(raw, spec);

      const sort = parseSort(raw['sort']);
      for (const order of sort) {
        if (!sortable.includes(order.field)) {
          throw badRequest('sort', `Sorting by "${order.field}" is not supported.`);
        }
      }

      // `parseFilter` surfaces malformed JSON as a SyntaxError, which no error registry maps - it would
      // leave the endpoint answering 500 to a mistyped query string.
      let decoded: unknown[];
      try {
        decoded = parseFilter(raw['filter']);
      } catch {
        throw badRequest('filter', 'The `filter` parameter must be a JSON-encoded array.');
      }

      const filter = decoded.map((item) => {
        const parsed: unknown = spec.filterItem ? spec.filterItem.parse(item) : item;
        assertFilterShape(parsed);
        const operators = filterable[parsed.field];
        if (!operators) {
          throw badRequest('filter', `Filtering by "${parsed.field}" is not supported.`);
        }
        if (!operators.includes(parsed.operator)) {
          throw badRequest(
            'filter',
            `Operator "${parsed.operator}" is not supported on "${parsed.field}".`,
          );
        }
        return parsed as unknown;
      });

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
