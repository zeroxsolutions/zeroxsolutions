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
import type { FilterableOf, FilterTree, FilterTreeGroup, SortField } from '@zeroxsolutions/query';
import type { TableConfig as PgTableConfig } from 'drizzle-orm/pg-core';
import { PgTable } from 'drizzle-orm/pg-core';
import type { SQLiteTable, TableConfig as SQLiteTableConfig } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';

/** The 15 comparison operators a filter clause may use; `filterOperatorSchema.enum.<op>` names one. */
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

/** A group joining child nodes by one conjunction - what makes `(a OR b) AND c` expressible. */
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

/** A filter operator, inferred from {@link filterOperatorSchema}. */
export type FilterOperator = z.infer<typeof filterOperatorSchema>;
/** A parsed filter clause, inferred from {@link filterValueSchema}. */
export type FilterValue = z.infer<typeof filterValueSchema>;

/**
 * The `filter`/`sort` fields a listable entity permits, keyed to its row (`$inferSelect`) type so a
 * renamed or removed column fails typecheck at the whitelist instead of silently going stale.
 */
export interface QueryableFields<TSelect> {
  filterable: readonly (keyof TSelect & string)[];
  sortable: readonly (keyof TSelect & string)[];
}

/** Turns a string into a `Date` for a column drizzle types as `date`; anything else passes through. */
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
 * condition widens the result and skipping a sort reorders it, both answering a question nobody asked.
 */
export class UnknownQueryField extends Error {
  constructor(field: string) {
    super(`No column resolves the field "${field}".`);
  }
}

/** An expression for one published path no column holds. `undefined` contributes no condition, like an empty `in`. */
export type FilterResolver = (leaf: FilterValue) => SQL | undefined;

/**
 * One resolver for each filter path the permit list `P` grants that is not a column of the table, and none for any
 * other name: a path permitted without an expression, or an expression for a path nobody permits, fails to compile.
 */
export type FilterResolvers<TTable extends FilterableTable, P> = {
  readonly [F in Exclude<keyof FilterableOf<P> & string, keyof TTable['_']['columns'] & string>]: FilterResolver;
};

/**
 * The resolver for a relationship filter: the relationship's name is no column, and the id it compares is held in its
 * foreign-key column. `{ region: columnResolver(places.regionId) }` declares one.
 *
 * @throws Error on an operator other than `equals` and `in`, the only two a relationship filter grants
 */
export function columnResolver(column: Column): FilterResolver {
  return (leaf) => {
    if (leaf.operator === 'equals') return eq(column, leaf.value);
    if (leaf.operator === 'in') return leaf.value.length > 0 ? inArray(column, leaf.value) : undefined;
    throw new Error(`A relationship filter answers equals and in, not "${leaf.operator}".`);
  };
}

/** What a filter may reach: the table to resolve fields against, the tree to build, and the paths no column holds. */
export interface FilterQuery<TTable extends FilterableTable = FilterableTable> {
  table: TTable;
  filter?: FilterNode[] | undefined;
  resolvers?: Readonly<Record<string, FilterResolver>> | undefined;
}

type Columns = Record<string, Column>;

/** What the tree walk needs at every node: how to resolve a field, and which dialect will run it. */
interface BuildContext {
  columns: Columns;
  caseInsensitiveOperator: boolean;
  resolvers: Readonly<Record<string, FilterResolver>>;
}

/**
 * The character that makes the next one literal. It is its own escape, so the character class below
 * must list it first: escaping `%` before `\` would re-escape the backslash the first pass added.
 */
const LIKE_ESCAPE = '\\';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `${LIKE_ESCAPE}${character}`);
}

/**
 * Case-insensitive text match on either dialect. Postgres `LIKE` is case-sensitive and needs `ILIKE`;
 * SQLite has no `ILIKE` at all and its `LIKE` is already case-insensitive for ASCII, so emitting one
 * operator for both made these three operators a syntax error on D1.
 */
function textMatch(context: BuildContext, column: Column, pattern: string): SQL {
  return context.caseInsensitiveOperator
    ? sql`${column} ilike ${pattern} escape '\\'`
    : sql`${column} like ${pattern} escape '\\'`;
}

function buildCondition(context: BuildContext, filter: FilterValue): SQL | undefined {
  // Parenthesized because a resolver may return a bare `a or b`, and `and()` joins its operands without
  // grouping them: beside a sibling or a soft-delete scope it would read `a or (b and deleted_at is null)`.
  if (Object.hasOwn(context.resolvers, filter.field)) {
    const expression = context.resolvers[filter.field]?.(filter);
    return expression === undefined ? undefined : sql`(${expression})`;
  }

  // Own keys only: the field is client-written, and `constructor` would otherwise answer from Object.prototype.
  const column = Object.hasOwn(context.columns, filter.field) ? context.columns[filter.field] : undefined;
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
 * @returns `undefined` when the tree contributes no condition - an absent or empty `filter`, an
 *   empty group, or an `in`/`notIn` over an empty array. A caller passes that straight to `.where()`.
 * @throws {@link UnknownQueryField} when a clause names a column the table does not hold
 * @example
 * ```ts
 * buildFilterConditions({ table: assessments, ...parsedQuery });
 * ```
 */
export function buildFilterConditions<TTable extends FilterableTable>({
  table,
  filter,
  resolvers,
}: FilterQuery<TTable>): SQL | undefined {
  if (!filter || filter.length === 0) return undefined;
  const conditions = buildNodes(
    {
      columns: getTableColumns(table) as Columns,
      caseInsensitiveOperator: is(table, PgTable),
      resolvers: resolvers ?? {},
    },
    filter,
  );
  return conditions.length > 0 ? and(...conditions) : undefined;
}

/**
 * Builds the `order by` clauses for a parsed sort, in the order the clauses were given.
 *
 * @param options.resolvers - an expression per sort path no column holds, tried before a column
 * @returns an empty array for an absent or empty `sort`, which orders nothing
 * @throws {@link UnknownQueryField} when a clause names a column the table does not hold and no
 *   resolver answers it
 * @example
 * ```ts
 * const orderClauses = buildOrderBy(users, [{ field: 'createdAt', direction: 'desc' }]);
 * ```
 */
export function buildOrderBy<TTable extends PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>>(
  table: TTable,
  sort: SortField[] | undefined,
  options: { resolvers?: Readonly<Record<string, () => SQL | Column>> } = {},
): SQL[] {
  if (!sort || sort.length === 0) return [];

  const columns = getTableColumns(table);
  const clauses: SQL[] = [];

  for (const item of sort) {
    const resolvers = options.resolvers ?? {};
    const expression = Object.hasOwn(resolvers, item.field)
      ? resolvers[item.field]?.()
      : Object.hasOwn(columns, item.field)
        ? columns[item.field]
        : undefined;

    if (!expression) throw new UnknownQueryField(item.field);

    if (item.direction === 'desc') clauses.push(desc(expression));
    else clauses.push(asc(expression));
  }

  return clauses;
}
