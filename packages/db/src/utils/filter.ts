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
  inArray,
  is,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notBetween,
  notInArray,
  or,
  sql
} from 'drizzle-orm';
import type { FilterTree, FilterTreeGroup, SortField } from '@zeroxsolutions/jsonapi';
import type { TableConfig as PgTableConfig } from 'drizzle-orm/pg-core';
import { PgTable } from 'drizzle-orm/pg-core';
import type { SQLiteTable, TableConfig as SQLiteTableConfig } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';
import { DEFAULT_OFFSET, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './constants.js';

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
  'notBetween',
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
  // `notBetween` needs both bounds: an open-ended exclusion is `lt` or `gt`, which the set already has.
  z.object({
    field: z.string(),
    operator: z.literal('notBetween'),
    value: z.object({ from: primitiveValue, to: primitiveValue }),
  }),
  // No `value` key at all, not an optional undefined one: `undefined` has no JSON Schema
  // representation, and one unrepresentable branch makes the whole document unemittable.
  z.object({
    field: z.string(),
    operator: z.enum(['isNull', 'isNotNull']),
  }),
]);

/**
 * A group joining child nodes by one conjunction - the wire package's type, executed here as it
 * stands. A group is what makes `(a OR b) AND c` expressible; a flat list of clauses can only ever
 * be an `AND`.
 */
export type FilterGroup = FilterTreeGroup<FilterValue>;

/** A node of that tree: a condition on a field, or a group of nodes. */
export type FilterNode = FilterTree<FilterValue>;

export const filterGroupSchema: z.ZodType<FilterGroup> = z.object({
  conjunction: z.enum(['and', 'or']),
  get children() {
    return z.array(filterNodeSchema);
  },
});

/** A filter tree node: {@link filterValueSchema} or {@link filterGroupSchema}. */
export const filterNodeSchema: z.ZodType<FilterNode> = z.union([
  filterValueSchema,
  filterGroupSchema,
]);

/** Whether a node joins children rather than comparing a field. */
export function isFilterGroup(node: FilterNode): node is FilterGroup {
  return 'conjunction' in node;
}

/** A single sort clause: a field and an `asc`/`desc` direction (defaults to `asc`). */
export const orderByValueSchema = z.object({
  field: z.string(),
  direction: z.enum(['asc', 'desc']).default('asc'),
});

/**
 * Shared list-query params. There is no `search`: a free-text term hides which field it searched, and
 * the standard forbids the name outright - it is a `contains` condition on a named field.
 *
 * `limit`/`offset` coerce because this schema is used directly as a transport query schema, where the
 * wire's type for a number is a string; `filters`/`orderBy` do not, because bracket grammar
 * (`filter[name][contains]`) is not expressible as a flat field and needs a real parser upstream.
 *
 * The bounds are the repository's own constants, not literals: `findAllAndCount` clamps a larger
 * limit to {@link MAX_PAGE_SIZE} and returns the short page silently, so a schema that accepted more
 * described a page size no read would ever serve.
 */
export const baseQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .max(MAX_PAGE_SIZE)
    .positive()
    .default(DEFAULT_PAGE_SIZE)
    .optional(),
  offset: z.coerce.number().int().min(0).default(DEFAULT_OFFSET).optional(),
  filters: z.array(filterNodeSchema).optional(),
  orderBy: z.array(orderByValueSchema).optional(),
});

/** A filter operator — inferred from {@link filterOperatorSchema}. */
export type FilterOperator = z.infer<typeof filterOperatorSchema>;
/** A parsed filter clause — inferred from {@link filterValueSchema}. */
export type FilterValue = z.infer<typeof filterValueSchema>;
/** A parsed sort clause - the wire package's `SortField`, which {@link orderByValueSchema} parses into. */
export type OrderByValue = SortField;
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

/** Coerce string values to Date for timestamp/date columns */
function coerceForColumn(column: Column, value: unknown): unknown {
  if (column.dataType === 'date' && typeof value === 'string') {
    const parsed = new Date(value);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return value;
}

/** Any table this toolkit builds conditions against. */
export type FilterableTable = PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>;

/**
 * A `filter` or `sort` named a field the table does not hold. Raised rather than skipped: skipping a
 * condition widens the result and skipping a sort reorders it, both silently answering a question
 * nobody asked. A permit-list makes this unreachable from the wire, which is why reaching it is a
 * programming error and not a client one.
 */
export class UnknownQueryField extends Error {
  constructor(field: string) {
    super(`No column resolves the field "${field}".`);
  }
}

/**
 * What a filter may reach. An options object rather than positional arguments, so widening the reach
 * later - a `relations` field for dot-paths - adds to what is declared instead of breaking callers.
 */
export interface FilterQuery<TTable extends FilterableTable = FilterableTable> {
  table: TTable;
  filters?: FilterNode[] | undefined;
}

type Columns = Record<string, Column>;

/** What the tree walk needs at every node: how to resolve a field, and which dialect will run it. */
interface BuildContext {
  columns: Columns;
  caseInsensitiveOperator: boolean;
}

/**
 * The character that makes the next one literal. Doubling as its own escape is why it is substituted
 * first below - escaping `%` before `\` would then escape the backslash the first pass just added.
 */
const LIKE_ESCAPE = '\\';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `${LIKE_ESCAPE}${character}`);
}

/**
 * Postgres `LIKE` is case-sensitive and needs `ILIKE`; SQLite has no `ILIKE` at all and its `LIKE`
 * is already case-insensitive for ASCII. Emitting one operator for both is what made these three
 * operators a syntax error on D1.
 */
function textMatch(context: BuildContext, column: Column, pattern: string): SQL {
  return context.caseInsensitiveOperator
    ? sql`${column} ilike ${pattern} escape '\\'`
    : sql`${column} like ${pattern} escape '\\'`;
}

function buildCondition(context: BuildContext, filter: FilterValue): SQL | undefined {
  const column = context.columns[filter.field];
  if (!column) throw new UnknownQueryField(filter.field);

  switch (filter.operator) {
    case 'equals':
      return eq(column, filter.value);
    case 'notEquals':
      return ne(column, filter.value);
    case 'contains':
      return textMatch(context, column, `%${escapeLikePattern(String(filter.value))}%`);
    case 'startsWith':
      return textMatch(context, column, `${escapeLikePattern(String(filter.value))}%`);
    case 'endsWith':
      return textMatch(context, column, `%${escapeLikePattern(String(filter.value))}`);
    case 'in':
      return filter.value.length > 0 ? inArray(column, filter.value) : undefined;
    case 'notIn':
      return filter.value.length > 0 ? notInArray(column, filter.value) : undefined;
    case 'gt':
      return gt(column, coerceForColumn(column, filter.value));
    case 'gte':
      return gte(column, coerceForColumn(column, filter.value));
    case 'lt':
      return lt(column, coerceForColumn(column, filter.value));
    case 'lte':
      return lte(column, coerceForColumn(column, filter.value));
    case 'between': {
      const from =
        filter.value.from !== undefined
          ? gte(column, coerceForColumn(column, filter.value.from))
          : undefined;
      const to =
        filter.value.to !== undefined
          ? lte(column, coerceForColumn(column, filter.value.to))
          : undefined;
      return from && to ? and(from, to) : (from ?? to);
    }
    case 'notBetween':
      return notBetween(
        column,
        coerceForColumn(column, filter.value.from),
        coerceForColumn(column, filter.value.to),
      );
    case 'isNull':
      return isNull(column);
    case 'isNotNull':
      return isNotNull(column);
  }
}

function buildNodes(context: BuildContext, nodes: readonly FilterNode[]): SQL[] {
  const conditions: SQL[] = [];
  for (const node of nodes) {
    const condition = isFilterGroup(node)
      ? buildGroup(context, node)
      : buildCondition(context, node);
    if (condition) conditions.push(condition);
  }
  return conditions;
}

function buildGroup(context: BuildContext, group: FilterGroup): SQL | undefined {
  const children = buildNodes(context, group.children);
  if (children.length === 0) return undefined;
  return group.conjunction === 'or' ? or(...children) : and(...children);
}

/**
 * Builds one SQL condition from a filter tree. Nodes at the root join conjunctively; a group joins
 * its children by its own conjunction.
 *
 * @param query - the table to resolve fields against, and the tree to build
 * @returns the condition, or `undefined` when the tree is empty
 * @example
 * ```ts
 * buildFilterConditions({ table: assessments, filters });
 * ```
 */
export function buildFilterConditions<TTable extends FilterableTable>({
  table,
  filters,
}: FilterQuery<TTable>): SQL | undefined {
  if (!filters || filters.length === 0) return undefined;
  const conditions = buildNodes(
    { columns: getTableColumns(table) as Columns, caseInsensitiveOperator: is(table, PgTable) },
    filters,
  );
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

    if (!column) throw new UnknownQueryField(item.field);

    if (item.direction === 'desc') clauses.push(desc(column));
    else clauses.push(asc(column));
  }

  return clauses;
}
