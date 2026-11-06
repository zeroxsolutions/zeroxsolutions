import type { Column, SQL } from 'drizzle-orm';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notBetween,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import type { FilterTree, FilterTreeGroup } from '@zeroxsolutions/query';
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
export const filterNodeSchema: z.ZodType<FilterNode> = z.union([filterValueSchema, filterGroupSchema]);

/** Whether a node joins children rather than comparing a field. */
export function isFilterGroup(node: FilterNode): node is FilterGroup {
  return 'conjunction' in node;
}

/** A filter operator, inferred from {@link filterOperatorSchema}. */
export type FilterOperator = z.infer<typeof filterOperatorSchema>;
/** A parsed filter clause, inferred from {@link filterValueSchema}. */
export type FilterValue = z.infer<typeof filterValueSchema>;

/** Turns a string into a `Date` for a column drizzle types as `date`; anything else passes through. */
function coerceForColumn(column: Column, value: unknown): unknown {
  if (column.dataType === 'date' && typeof value === 'string') {
    const parsed = new Date(value);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return value;
}

/**
 * A `filter` or an `orderBy` named a field the table does not hold. Raised rather than skipped: skipping a condition
 * widens the result and skipping an order reorders it, both answering a question nobody asked.
 */
export class UnknownQueryField extends Error {
  constructor(field: string) {
    super(`No column resolves the field "${field}".`);
  }
}

/**
 * What a `virtual` name is decided against: the instant the finder was handed, and the request's own values it was
 * handed as `context`, such as a traveller's position. The finder passes `context` through unchecked; `undefined` where
 * the caller handed none.
 */
export interface VirtualContext<TContext = unknown> {
  at: Date;
  context: TContext | undefined;
}

/**
 * A filter or an order name no column holds, as `READS` declares it: the expression a condition on it becomes, and the
 * expression it orders by. A `filter` answering `undefined` contributes no condition, like an empty `in`.
 */
export interface VirtualField<TContext = unknown> {
  // Methods, not function properties: a method's parameters compare both ways, so a `READS` typed by its own context
  // is handed to a base that holds every context's `READS` as `Reads<TSchema>`.
  filter?(condition: FilterValue, context: VirtualContext<TContext>): SQL | undefined;
  order?(context: VirtualContext<TContext>): SQL | Column;
  /**
   * Puts the rows whose `order` value is NULL first or last, whether the sort is ascending or descending. When omitted,
   * the database decides: last on ascending, first on descending.
   */
  nulls?: NullsPlacement;
}

/** Whether rows with a NULL value sort first or last. */
export type NullsPlacement = 'first' | 'last';

/** What resolving a field needs: the table's columns, its relations to one row by their key, and its `virtual` names. */
export interface FieldContext {
  columns: Readonly<Record<string, Column>>;
  /** Each relation to one row, keyed by its name, mapped to the one column holding the related row's key. */
  relationKeys: Readonly<Record<string, Column>>;
  virtual: Readonly<Record<string, VirtualField>>;
  /** Where each column's NULL rows sort, as `READS` declares it. */
  nulls: Readonly<Partial<Record<string, NullsPlacement>>>;
  at: Date;
  context: unknown;
  /** Postgres matches text case-insensitively with `ILIKE`; SQLite has no `ILIKE`, and its `LIKE` already is. */
  caseInsensitiveOperator: boolean;
}

/**
 * The character that makes the next one literal. It is its own escape, so the character class below
 * must list it first: escaping `%` before `\` would re-escape the backslash the first pass added.
 */
const LIKE_ESCAPE = '\\';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `${LIKE_ESCAPE}${character}`);
}

function textMatch(context: FieldContext, column: Column, pattern: string): SQL {
  return context.caseInsensitiveOperator
    ? sql`${column} ilike ${pattern} escape '\\'`
    : sql`${column} like ${pattern} escape '\\'`;
}

/** A relationship filter compares the related row's id, which the relation's key column holds. */
function relationCondition(column: Column, filter: FilterValue): SQL | undefined {
  if (filter.operator === 'equals') return eq(column, filter.value);
  if (filter.operator === 'in') return filter.value.length > 0 ? inArray(column, filter.value) : undefined;
  throw new Error(`A relationship filter answers equals and in, not "${filter.operator}".`);
}

function buildCondition(context: FieldContext, filter: FilterValue): SQL | undefined {
  // Own keys only: the field is client-written, and `constructor` would otherwise answer from Object.prototype.
  const virtual = Object.hasOwn(context.virtual, filter.field) ? context.virtual[filter.field] : undefined;
  if (virtual?.filter) {
    // Parenthesized because the expression may be a bare `a or b`, and `and()` joins its operands without grouping
    // them: beside a sibling or the soft-delete condition it would read `a or (b and deleted_at is null)`.
    const expression = virtual.filter(filter, { at: context.at, context: context.context });
    return expression === undefined ? undefined : sql`(${expression})`;
  }
  const relationKey = Object.hasOwn(context.relationKeys, filter.field)
    ? context.relationKeys[filter.field]
    : undefined;
  if (relationKey) return relationCondition(relationKey, filter);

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
        filter.value.from !== undefined ? gte(column, coerceForColumn(column, filter.value.from)) : undefined;
      const to = filter.value.to !== undefined ? lte(column, coerceForColumn(column, filter.value.to)) : undefined;
      return from && to ? and(from, to) : (from ?? to);
    }
    case 'notBetween':
      return notBetween(column, coerceForColumn(column, filter.value.from), coerceForColumn(column, filter.value.to));
    case 'isNull':
      return isNull(column);
    case 'isNotNull':
      return isNotNull(column);
  }
}

function buildNodes(context: FieldContext, nodes: readonly FilterNode[]): SQL[] {
  const conditions: SQL[] = [];
  for (const node of nodes) {
    const condition = isFilterGroup(node) ? buildGroup(context, node) : buildCondition(context, node);
    if (condition) conditions.push(condition);
  }
  return conditions;
}

function buildGroup(context: FieldContext, group: FilterGroup): SQL | undefined {
  const children = buildNodes(context, group.children);
  if (children.length === 0) return undefined;
  return group.conjunction === 'or' ? or(...children) : and(...children);
}

/**
 * One SQL condition from a filter tree. Nodes at the root join conjunctively; a group joins its children by its own
 * conjunction. A field resolves to a `virtual` name first, then to a relation to one row, then to a column.
 *
 * @returns `undefined` when the tree contributes no condition - an absent or empty `filter`, an empty group, or an
 *   `in`/`notIn` over an empty array
 * @throws {@link UnknownQueryField} when a clause names a field nothing resolves
 */
export function whereOf(context: FieldContext, filter: readonly FilterNode[] | undefined): SQL | undefined {
  if (!filter || filter.length === 0) return undefined;
  const conditions = buildNodes(context, filter);
  return conditions.length > 0 ? and(...conditions) : undefined;
}

/**
 * The `order by` clauses for an order, followed by each primary key column it does not name, ascending: rows that tie
 * on the requested order have none of their own, and two pages cut from two orders of the same rows repeat one and
 * skip another. A field resolves to a `virtual` name first, then to a column.
 *
 * @throws {@link UnknownQueryField} when an entry names a field nothing resolves
 */
export function orderOf(
  context: FieldContext,
  orderBy: readonly { field: string; direction: 'asc' | 'desc' }[] | undefined,
  primaryKey: readonly string[],
): SQL[] {
  const requested = orderBy ?? [];
  const named = new Set(requested.map((entry) => entry.field));
  const entries = [
    ...requested,
    ...primaryKey.filter((key) => !named.has(key)).map((key) => ({ field: key, direction: 'asc' as const })),
  ];
  return entries.map((entry) => {
    const virtual = Object.hasOwn(context.virtual, entry.field) ? context.virtual[entry.field] : undefined;
    const virtualOrder = virtual?.order?.({ at: context.at, context: context.context });
    const expression =
      virtualOrder ?? (Object.hasOwn(context.columns, entry.field) ? context.columns[entry.field] : undefined);
    if (!expression) throw new UnknownQueryField(entry.field);
    const ordered = entry.direction === 'desc' ? desc(expression) : asc(expression);
    const nulls = virtualOrder
      ? virtual?.nulls
      : Object.hasOwn(context.nulls, entry.field)
        ? context.nulls[entry.field]
        : undefined;
    // Raw, because a placement is a keyword and not a value; the type admits only its two literals.
    return nulls === undefined ? ordered : sql`${ordered} nulls ${sql.raw(nulls)}`;
  });
}
