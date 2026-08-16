import type { ZodType } from 'zod';
import type { FilterTree, FilterTreeBounds, FilterTreeGroup, RawFilterCondition } from './filter.js';
import type { SortField } from './sort.js';
import { QueryNotPermitted } from './query-error.js';
import type { CollectionQuerySpec, GuardedCollectionQuery } from './query-spec.js';

/**
 * A query as some wire spelling read it, before the permit-list has seen it.
 *
 * **This is the seam between the two halves of the package.** How the families were spelled - JSON
 * per family here, bracket segments under a hypermedia standard - is settled by the time a query
 * reaches this shape, so the permit-list below is written once and both spellings share it. Which is
 * what lets a product change how its clients spell a filter without touching what they may filter on.
 */
export interface ParsedCollectionQuery {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<RawFilterCondition>[];
  fields: Record<string, string[]>;
  include: string[];
}

const refuse = (parameter: string, detail: string) => new QueryNotPermitted(parameter, detail);

const isGroup = <Leaf>(node: FilterTree<Leaf>): node is FilterTreeGroup<Leaf> =>
  typeof node === 'object' && node !== null && 'conjunction' in node;

/**
 * Walks the tree once for both bounds. An unbounded filter is arbitrary join work any caller can
 * order, so the cap is part of the permit-list rather than of either parser - both spellings produce
 * the same tree, and checking it here is what stops the two from drifting on how deep is too deep.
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

/**
 * Reads a value in the type its field was declared to hold, member by member - `in` carries a list
 * and `between` a pair, and comparing a number against its text is the defect this prevents.
 */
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
 * Refuses every part of a parsed query the declaration does not name, and reads each filter value in
 * the type its field declares.
 *
 * An **omitted permit-list permits nothing**: a column added to a table later is refused until
 * someone names it, rather than exposed until someone hides it. `sortable` carries the same weight as
 * `filterable`, since paging a hidden column's order reveals it without ever reading the field.
 *
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function guardCollectionQuery(
  parsed: ParsedCollectionQuery,
  spec: CollectionQuerySpec = {},
): GuardedCollectionQuery<unknown> {
  const sortable = spec.sortable ?? [];
  const filterable = spec.filterable ?? {};
  const fields = spec.fields ?? {};
  const include = spec.include ?? [];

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
    if (!spec.filterItem) return typed;
    const read = spec.filterItem.safeParse(typed);
    if (!read.success) {
      // The caller's vocabulary refused it. Answer in this package's own error rather than leaking
      // zod's, so a transport maps one type here and not one per filter schema a product passes in.
      throw refuse('filter', `"${condition.operator}" cannot be applied to "${condition.field}" that way.`);
    }
    return read.data as unknown;
  };

  const guardTree = (nodes: FilterTree<RawFilterCondition>[]): FilterTree<unknown>[] =>
    nodes.map((node) =>
      isGroup(node) ? { conjunction: node.conjunction, children: guardTree(node.children) } : guardCondition(node),
    );

  assertBounds(parsed.filter, spec);
  const filter = guardTree(parsed.filter);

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

  for (const path of parsed.include) {
    if (!include.includes(path)) {
      throw refuse('include', `Including "${path}" is not supported.`);
    }
  }

  return { ...parsed, filter };
}
