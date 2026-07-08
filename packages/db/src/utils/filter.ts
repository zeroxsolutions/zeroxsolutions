import type {
  Column,
  SQL} from 'drizzle-orm';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray
} from 'drizzle-orm';
import type { PgTable, TableConfig as PgTableConfig } from 'drizzle-orm/pg-core';
import type { SQLiteTable, TableConfig as SQLiteTableConfig } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';

/** The set of comparison operators a filter clause may use (`equals`, `in`, `between`, `isNull`, …). */
export const filterOperatorSchema = z.enum([
  'equals',
  'notEquals',
  'in',
  'notIn',
  'contains',
  'startsWith',
  'endsWith',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'isNull',
  'isNotNull',
]);

const primitiveValue = z.union([z.string(), z.number(), z.boolean()]);

/** A single filter clause: a field, an operator, and an operator-appropriate value (scalar, array, or range). */
export const filterValueSchema = z.discriminatedUnion('operator', [
  z.object({
    field: z.string(),
    operator: z.enum(['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte', 'contains', 'startsWith', 'endsWith']),
    value: primitiveValue,
  }),
  z.object({
    field: z.string(),
    operator: z.enum(['in', 'notIn']),
    value: z.array(primitiveValue),
  }),
  z.object({
    field: z.string(),
    operator: z.literal('between'),
    value: z
      .object({
        from: primitiveValue.optional(),
        to: primitiveValue.optional(),
      })
      .default({}),
  }),
  z.object({
    field: z.string(),
    operator: z.enum(['isNull', 'isNotNull']),
    value: z.undefined().optional(),
  }),
]);

/** A single sort clause: a field and an `asc`/`desc` direction (defaults to `asc`). */
export const orderByValueSchema = z.object({
  field: z.string(),
  direction: z.enum(['asc', 'desc']).default('asc'),
});

/** Shared list-query params — `search`, `limit`, `offset`, plus JSON-encoded `filters`/`orderBy` decoded into arrays. */
export const baseQuerySchema = z.object({
  search: z.string().trim().optional(),
  limit: z.coerce.number().int().max(200).positive().default(20).optional(),
  offset: z.coerce.number().int().min(0).default(0).optional(),
  filters: z
    .string()
    .transform((raw) => JSON.parse(raw))
    .pipe(z.array(filterValueSchema))
    .optional(),
  orderBy: z
    .string()
    .transform((raw) => JSON.parse(raw))
    .pipe(z.array(orderByValueSchema))
    .optional(),
});

/** A filter operator — inferred from {@link filterOperatorSchema}. */
export type FilterOperator = z.infer<typeof filterOperatorSchema>;
/** A parsed filter clause — inferred from {@link filterValueSchema}. */
export type FilterValue = z.infer<typeof filterValueSchema>;
/** A parsed sort clause — inferred from {@link orderByValueSchema}. */
export type OrderByValue = z.infer<typeof orderByValueSchema>;
/** Parsed shared list-query params — inferred from {@link baseQuerySchema}. */
export type BaseQuery = z.infer<typeof baseQuerySchema>;

/**
 * The `filter`/`sort` fields a listable entity permits — keyed to its row (`$inferSelect`) type, so a
 * renamed or removed column fails typecheck at the whitelist instead of silently going stale. A
 * repository finder asserts a request's fields against this before building SQL; any field outside it
 * is rejected.
 */
export interface QueryableFields<TSelect> {
  filterable: readonly (keyof TSelect & string)[];
  sortable: readonly (keyof TSelect & string)[];
}

/**
 * Converts a parsed BaseQuery (with filters/orderBy as arrays) back to
 * the raw string format expected by hono hc clients.
 */
export function serializeQuery<T extends Partial<BaseQuery>>(
  query: T,
): Omit<T, 'filters' | 'orderBy'> & { filters?: string; orderBy?: string } {
  const { filters, orderBy, ...rest } = query;
  return {
    ...rest,
    ...(filters !== undefined ? { filters: JSON.stringify(filters) } : {}),
    ...(orderBy !== undefined ? { orderBy: JSON.stringify(orderBy) } : {}),
  } as Omit<T, 'filters' | 'orderBy'> & { filters?: string; orderBy?: string };
}

/** Coerce string values to Date for timestamp/date columns */
function coerceForColumn(column: Column, value: unknown): unknown {
  if (column.dataType === 'date' && typeof value === 'string') {
    const parsed = new Date(value);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return value;
}

/**
 * Build filter conditions from FilterValue array
 *
 * @param table - The drizzle table schema or map of table schemas
 * @param filters - Array of filter values to apply
 * @returns SQL condition or undefined if no valid filters
 * @example
 * ```ts
 * const filterCondition = buildFilterConditions(assessments, filters);
 * ```
 */
export function buildFilterConditions<TTable extends PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>>(
  table: TTable,
  filters: FilterValue[] | undefined,
): SQL | undefined {
  if (!filters || filters.length === 0) return undefined;
  const conditions: SQL[] = [];
  const columns = getTableColumns(table);

  for (const filter of filters) {
    const column = columns[filter.field];
    if (!column) continue;

    switch (filter.operator) {
      case 'equals':
        conditions.push(eq(column, filter.value));
        break;
      case 'notEquals':
        conditions.push(ne(column, filter.value));
        break;
      case 'contains':
        conditions.push(ilike(column, `%${filter.value}%`));
        break;
      case 'startsWith':
        conditions.push(ilike(column, `${filter.value}%`));
        break;
      case 'endsWith':
        conditions.push(ilike(column, `%${filter.value}`));
        break;
      case 'in':
        if (filter.value.length > 0) conditions.push(inArray(column, filter.value));
        break;
      case 'notIn':
        if (filter.value.length > 0) conditions.push(notInArray(column, filter.value));
        break;
      case 'gt':
        conditions.push(gt(column, coerceForColumn(column, filter.value)));
        break;
      case 'gte':
        conditions.push(gte(column, coerceForColumn(column, filter.value)));
        break;
      case 'lt':
        conditions.push(lt(column, coerceForColumn(column, filter.value)));
        break;
      case 'lte':
        conditions.push(lte(column, coerceForColumn(column, filter.value)));
        break;
      case 'between':
        if (filter.value.from !== undefined) conditions.push(gte(column, coerceForColumn(column, filter.value.from)));
        if (filter.value.to !== undefined) conditions.push(lte(column, coerceForColumn(column, filter.value.to)));
        break;
      case 'isNull':
        conditions.push(isNull(column));
        break;
      case 'isNotNull':
        conditions.push(isNotNull(column));
        break;
    }
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

/**
 * Build order by clauses from OrderByValue array
 *
 * @param table - The drizzle table schema
 * @param orderBy - Array of order by values (field and direction)
 * @returns Array of SQL expressions for ordering
 * @example
 * ```ts
 * const orderClauses = buildOrderBy(users, [{ field: 'createdAt', direction: 'desc' }]);
 * ```
 */
export function buildOrderBy<TTable extends PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>>(
  table: TTable,
  orderBy: OrderByValue[] | undefined,
): SQL[] {
  if (!orderBy || orderBy.length === 0) return [];

  const columns = getTableColumns(table);
  const clauses: SQL[] = [];

  for (const item of orderBy) {
    const column = columns[item.field];

    if (!column) continue;

    if (item.direction === 'desc') clauses.push(desc(column));
    else clauses.push(asc(column));
  }

  return clauses;
}
