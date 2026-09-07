import type { ZodType } from 'zod';
import type { FilterTree, FilterTreeBounds, FilterTreeGroup, RawFilterCondition } from './filter.js';
import type { SortField } from './collection-query.js';
import { QueryNotPermitted } from './query-error.js';
import type { CollectionQueryPermits, ResourceQueryPermits } from './query-permits.js';
import type { GuardedCollectionQuery } from './collection-query.js';
import type { ResourceQuery } from './collection-query.js';

/**
 * A query as some wire spelling read it, before the permit-list has seen it - the seam between the two halves of the
 * package. Which spelling produced it is settled by here, so the guard below is written once and both spellings share
 * it, and a product can change how its clients spell a filter without touching what they may filter on.
 */
export interface ParsedCollectionQuery {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<RawFilterCondition>[];
  fields: Record<string, string[]>;
  include?: string[];
}

const refuse = (parameter: string, detail: string): QueryNotPermitted => new QueryNotPermitted(parameter, detail);

const isGroup = <Leaf>(node: FilterTree<Leaf>): node is FilterTreeGroup<Leaf> =>
  typeof node === 'object' && node !== null && 'conjunction' in node;

/**
 * Walks the tree once for both bounds. The cap lives in the permit-list rather than in either parser because both
 * spellings produce this same tree, and a copy in each would drift on how deep is too deep with both suites green.
 */
function assertBounds(nodes: readonly FilterTree<RawFilterCondition>[], bounds: FilterTreeBounds): void {
  const walk = (level: readonly FilterTree<RawFilterCondition>[], depth: number, counted: { total: number }): void => {
    if (bounds.maxDepth !== undefined && level.length > 0 && depth > bounds.maxDepth) {
      throw refuse('filter', `A filter tree may not nest past ${bounds.maxDepth}.`);
    }
    for (const node of level) {
      counted.total += 1;
      if (bounds.maxNodes !== undefined && counted.total > bounds.maxNodes) {
        throw refuse('filter', `A filter tree may not carry more than ${bounds.maxNodes} nodes.`);
      }
      if (isGroup(node)) walk(node.children, depth + 1, counted);
    }
  };
  walk(nodes, 1, { total: 0 });
}

/** Reads a value in the type its field declares, member by member - `in` carries a list and `between` a pair. */
function typeValue(type: ZodType | undefined, value: unknown, field: string): unknown {
  if (type === undefined || value === undefined) return value;
  const read = (member: unknown): unknown => {
    const result = type.safeParse(member);
    if (!result.success) {
      throw refuse('filter', `"${String(member)}" is not a valid value for "${field}".`);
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
 * Refuses the two families that shape a document - the half a collection read and a read-one share, so a client asking
 * for a hidden attribute is answered the same way whichever endpoint it asked.
 *
 * @throws {@link QueryNotPermitted} on a type or a path outside the permit-list
 */
function guardDocumentShape(parsed: ResourceQuery, permits: ResourceQueryPermits): void {
  const fields = permits.fields ?? {};
  const include = permits.include ?? [];

  for (const [type, names] of Object.entries(parsed.fields)) {
    const permitted = fields[type];
    if (!permitted) {
      throw refuse(`fields[${type}]`, `Sparse fieldsets are not supported for "${type}".`);
    }
    for (const name of names) {
      if (!permitted.includes(name)) {
        throw refuse(`fields[${type}]`, `"${name}" is not a field of "${type}".`);
      }
    }
  }

  for (const path of parsed.include ?? []) {
    if (!include.includes(path)) {
      throw refuse('include', `Including "${path}" is not supported.`);
    }
  }
}

/**
 * Refuses every part of a parsed query the declaration does not name, and reads each filter value in its field's type.
 *
 * An omitted permit-list permits nothing: a column added to a table later is refused until someone names it, rather
 * than exposed until someone hides it. `sortable` weighs as much as `filterable` - paging a hidden column's order
 * reveals it without ever reading the field.
 *
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function guardCollectionQuery(
  parsed: ParsedCollectionQuery,
  permits: CollectionQueryPermits = {},
): GuardedCollectionQuery<unknown> {
  const sortable = permits.sortable ?? [];
  const filterable = permits.filterable ?? {};

  for (const order of parsed.sort) {
    if (!sortable.includes(order.field)) {
      throw refuse('sort', `Sorting by "${order.field}" is not supported.`);
    }
  }

  const guardCondition = (condition: RawFilterCondition): unknown => {
    const declared = filterable[condition.field];
    if (!declared) {
      throw refuse('filter', `Filtering by "${condition.field}" is not supported.`);
    }
    if (!declared.operators.includes(condition.operator)) {
      throw refuse('filter', `Operator "${condition.operator}" is not supported on "${condition.field}".`);
    }
    const typed = { ...condition, value: typeValue(declared.type, condition.value, condition.field) };
    // `isNull` and its kind carry no value; dropping the key keeps a discriminated union parseable.
    if (typed.value === undefined) delete (typed as { value?: unknown }).value;
    if (!permits.filterItem) return typed;
    const read = permits.filterItem.safeParse(typed);
    if (!read.success) {
      // Answered as this package's own error, not zod's, so a transport maps one type, not one per filter schema.
      throw refuse('filter', `"${condition.operator}" cannot be applied to "${condition.field}" that way.`);
    }
    return read.data as unknown;
  };

  const guardTree = (nodes: FilterTree<RawFilterCondition>[]): FilterTree<unknown>[] =>
    nodes.map((node) =>
      isGroup(node) ? { conjunction: node.conjunction, children: guardTree(node.children) } : guardCondition(node),
    );

  assertBounds(parsed.filter, permits);
  const filter = guardTree(parsed.filter);

  guardDocumentShape(parsed, permits);
  return { ...parsed, filter };
}

/**
 * Refuses everything in a read-one query the declaration does not name.
 *
 * There is nothing to narrow - both families are names all the way through - so what comes back is what went in, and a
 * caller keeps this call only for what it THROWS.
 *
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function guardResourceQuery(parsed: ResourceQuery, permits: ResourceQueryPermits = {}): ResourceQuery {
  guardDocumentShape(parsed, permits);
  return parsed;
}
