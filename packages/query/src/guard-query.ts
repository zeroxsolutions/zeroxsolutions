import type { ZodType } from 'zod';
import type { FilterTree, FilterTreeBounds, FilterTreeGroup, RawFilterCondition } from './filter.js';
import type { SortField } from './collection-query.js';
import { QueryNotPermitted } from './query-error.js';
import { computedNames, type CollectionQueryPermits, type ResourceQueryPermits } from './query-permits.js';
import type { GuardedCollectionQuery, PermittedResourceQuery, ResourceQuery } from './collection-query.js';

/**
 * A query as the reader produced it, before the permit-list has seen it - the seam between reading and guarding.
 * Nothing below here knows a query string existed, which is what lets the guard answer for the permit-list alone.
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

/**
 * Refuses a leaf whose `requires` has no sibling in its own `and` group. A sibling in an enclosing group does not
 * count, and neither does one across an `or`: either lets the leaf match on its own, which is the comparison
 * `requires` exists to rule out.
 */
function assertRequires(
  nodes: readonly FilterTree<RawFilterCondition>[],
  conjunction: 'and' | 'or',
  filterable: NonNullable<CollectionQueryPermits['filterable']>,
): void {
  const present =
    conjunction === 'and'
      ? new Set(nodes.filter((node) => !isGroup(node)).map((node) => (node as RawFilterCondition).field))
      : new Set<string>();
  for (const node of nodes) {
    if (isGroup(node)) {
      assertRequires(node.children, node.conjunction, filterable);
      continue;
    }
    for (const needed of filterable[node.field]?.requires ?? []) {
      if (!present.has(needed)) {
        throw refuse(node.parameter ?? 'filter', `"${node.field}" needs "${needed}" beside it in the same and group.`);
      }
    }
  }
}

/** Reads a value in the type its field declares, member by member - `in` carries a list and `between` a pair. */
function typeValue(type: ZodType | undefined, value: unknown, field: string, parameter: string): unknown {
  if (type === undefined || value === undefined) return value;
  const read = (member: unknown): unknown => {
    const result = type.safeParse(member);
    if (!result.success) {
      throw refuse(parameter, `"${String(member)}" is not a valid value for "${field}".`);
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
 * Refuses the two families that shape a document, then answers the fieldsets a read is made under - the half a
 * collection read and a read-one share, so a client asking for a hidden attribute is answered the same way whichever
 * endpoint it asked.
 *
 * A permitted type the query names no fieldset for is answered with its whole permitted list, and a computed name is
 * dropped from the fieldset that asked for it: what reaches a finder is always the columns and relations to load.
 * `include` is answered as it came, since an absent one and an empty one are two different documents.
 *
 * @throws {@link QueryNotPermitted} on a type, a field or a path outside the permit-list
 */
function guardDocumentShape(parsed: ResourceQuery, permits: ResourceQueryPermits): ResourceQuery {
  const permitted = permits.fields ?? {};
  const computed = permits.computed ?? {};
  const include = permits.include ?? [];

  const fields: Record<string, string[]> = {};
  for (const [type, names] of Object.entries(parsed.fields)) {
    const selectable = permitted[type];
    const answered = computedNames(computed[type]);
    if (!selectable && answered.length === 0) {
      throw refuse(`fields[${type}]`, `Sparse fieldsets are not supported for "${type}".`);
    }
    for (const name of names) {
      if (!selectable?.includes(name) && !answered.includes(name)) {
        throw refuse(`fields[${type}]`, `"${name}" is not a field of "${type}".`);
      }
    }
    fields[type] = names.filter((name) => !answered.includes(name));
  }
  for (const [type, names] of Object.entries(permitted)) {
    const answered = computedNames(computed[type]);
    fields[type] ??= names.filter((name) => !answered.includes(name));
  }

  if (parsed.include !== undefined && include.length === 0) {
    throw refuse('include', 'This endpoint does not support include.');
  }

  for (const path of parsed.include ?? []) {
    if (!include.includes(path)) {
      throw refuse('include', `Including "${path}" is not supported.`);
    }
  }

  return parsed.include === undefined ? { fields } : { fields, include: parsed.include };
}

/**
 * Refuses every part of a parsed query the declaration does not name, and reads each filter value in its field's type.
 *
 * An omitted permit-list permits nothing: a column added to a table later is refused until someone names it, rather
 * than exposed until someone hides it. `sortable` weighs as much as `filterable` - paging a hidden column's order
 * reveals it without ever reading the field.
 *
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 * @throws {@link QueryNotPermitted} on a leaf whose `requires` names a path with no sibling condition in its own `and`
 *   group, and on an order whose `sortRequires` names a path with no condition in the root group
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

  const rootFields = new Set(
    parsed.filter.filter((node) => !isGroup(node)).map((node) => (node as RawFilterCondition).field),
  );
  for (const order of parsed.sort) {
    for (const needed of permits.sortRequires?.[order.field] ?? []) {
      if (!rootFields.has(needed)) throw refuse('sort', `Sorting by "${order.field}" needs "${needed}" in the filter.`);
    }
  }

  const guardCondition = (raw: RawFilterCondition): unknown => {
    const { parameter = 'filter', shorthand, ...leaf } = raw;
    const declared = filterable[leaf.field];
    if (!declared) {
      throw refuse(parameter, `Filtering by "${leaf.field}" is not supported.`);
    }
    // One shorthand value on a name granting `in` alone asks for that one member.
    const condition =
      shorthand &&
      leaf.operator === 'equals' &&
      !declared.operators.includes('equals') &&
      declared.operators.includes('in')
        ? { ...leaf, operator: 'in', value: [leaf.value] }
        : leaf;
    if (!declared.operators.includes(condition.operator)) {
      throw refuse(parameter, `Operator "${condition.operator}" is not supported on "${condition.field}".`);
    }
    const typed = { ...condition, value: typeValue(declared.type, condition.value, condition.field, parameter) };
    // `isNull` and its kind carry no value; dropping the key keeps a discriminated union parseable.
    if (typed.value === undefined) delete (typed as { value?: unknown }).value;
    if (!permits.filterItem) return typed;
    const read = permits.filterItem.safeParse(typed);
    if (!read.success) {
      // Answered as this package's own error, not zod's, so a transport maps one type, not one per filter schema.
      throw refuse(parameter, `"${condition.operator}" cannot be applied to "${condition.field}" that way.`);
    }
    return read.data as unknown;
  };

  const guardTree = (nodes: FilterTree<RawFilterCondition>[]): FilterTree<unknown>[] =>
    nodes.map((node) =>
      isGroup(node) ? { conjunction: node.conjunction, children: guardTree(node.children) } : guardCondition(node),
    );

  assertBounds(parsed.filter, permits);
  assertRequires(parsed.filter, 'and', filterable);
  const filter = guardTree(parsed.filter);

  return { ...parsed, filter, ...guardDocumentShape(parsed, permits) };
}

/**
 * Refuses everything in a read-one query the permit-list does not name, and answers it as the read to make: every
 * permitted type carries a fieldset, and no fieldset carries a computed name.
 *
 * Run over a query another permit-list already guarded - an edge handing its client's query to the service behind it -
 * it answers that service's own query type, so the object the edge renders is checked against what the service permits.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function guardResourceQuery<const P extends ResourceQueryPermits = ResourceQueryPermits>(
  parsed: ResourceQuery,
  permits?: P,
): PermittedResourceQuery<P> {
  return guardDocumentShape(parsed, permits ?? {}) as PermittedResourceQuery<P>;
}
