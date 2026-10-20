import type { ClientCollectionQuery } from './client-query.js';
import type { PermittedCollectionQuery, RenderableCollectionQuery } from './collection-query.js';
import type { FilterTree, FilterTreeGroup } from './filter.js';
import type { CollectionQueryPermits } from './query-permits.js';

/** A condition as far as rendering cares: a field, an operator, and whatever value it carries. */
interface RenderableCondition {
  field: string;
  operator: string;
  value?: unknown;
}

const isGroup = <Leaf>(node: FilterTree<Leaf>): node is FilterTreeGroup<Leaf> =>
  typeof node === 'object' && node !== null && 'conjunction' in node;

function renderValue(prefix: string, value: unknown, into: Record<string, string>): void {
  if (value === undefined) return;
  if (Array.isArray(value)) {
    // Indexed rather than a repeated `value[]`, because a flat map cannot carry one key twice.
    value.forEach((member, index) => renderValue(`${prefix}[${index}]`, member, into));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, member] of Object.entries(value)) renderValue(`${prefix}[${key}]`, member, into);
    return;
  }
  into[prefix] = String(value);
}

/** A value the shorthand can carry: text, a number or a boolean holding no comma, since a comma splits a list. */
const commaFree = (value: unknown): boolean =>
  value !== null && typeof value !== 'object' && value !== undefined && !String(value).includes(',');

/**
 * The shorthand text for a root condition, or `undefined` where only the long form says it: an `equals` on one
 * comma-free value, or an `in` of two or more comma-free items. One `in` item stays long, because one shorthand value
 * reads back as `equals`.
 */
function shorthandValue(condition: RenderableCondition): string | undefined {
  if (condition.operator === 'equals' && commaFree(condition.value)) return String(condition.value);
  if (
    condition.operator === 'in' &&
    Array.isArray(condition.value) &&
    condition.value.length > 1 &&
    condition.value.every(commaFree)
  ) {
    return condition.value.map(String).join(',');
  }
  return undefined;
}

/** Depth-first, so a child follows the group it names - labels are positional and parsing resolves them away. */
function renderNodes(
  nodes: readonly FilterTree<unknown>[],
  parent: string | undefined,
  into: Record<string, string>,
  counter: { next: number },
  shorthanded: Set<string>,
): void {
  for (const node of nodes) {
    if (!isGroup(node) && parent === undefined && !shorthanded.has(`filter[${(node as RenderableCondition).field}]`)) {
      const condition = node as RenderableCondition;
      const key = `filter[${condition.field}]`;
      const shorthand = shorthandValue(condition);
      if (shorthand !== undefined) {
        into[key] = shorthand;
        shorthanded.add(key);
        continue;
      }
    }
    const label = `f${counter.next++}`;
    if (isGroup(node)) {
      into[`filter[${label}][group][conjunction]`] = node.conjunction;
      if (parent !== undefined) into[`filter[${label}][group][memberOf]`] = parent;
      renderNodes(node.children, label, into, counter, shorthanded);
      continue;
    }
    const condition = node as RenderableCondition;
    into[`filter[${label}][condition][path]`] = condition.field;
    into[`filter[${label}][condition][operator]`] = condition.operator;
    renderValue(`filter[${label}][condition][value]`, condition.value, into);
    if (parent !== undefined) into[`filter[${label}][condition][memberOf]`] = parent;
  }
}

/**
 * The flat parameter map for a query of any shape. Exported for `renderCollectionQuery`, below in this file, and
 * for this file's own spec; the package index re-exports `renderCollectionQuery` by name, so no caller outside
 * it can render bare strings.
 */
export function renderQueryParams(query: RenderableCollectionQuery<unknown>): Record<string, string> {
  const rendered: Record<string, string> = {};

  if (query.offset !== undefined) rendered['page[offset]'] = String(query.offset);
  if (query.limit !== undefined) rendered['page[limit]'] = String(query.limit);

  if (query.sort?.length) {
    rendered['sort'] = query.sort.map(({ field, direction }) => (direction === 'desc' ? `-${field}` : field)).join(',');
  }

  if (query.filter?.length) renderNodes(query.filter, undefined, rendered, { next: 0 }, new Set());

  for (const [type, names] of Object.entries(query.fields ?? {})) {
    rendered[`fields[${type}]`] = names.join(',');
  }

  if (query.include?.length) rendered['include'] = query.include.join(',');

  return rendered;
}

/**
 * Renders a query object into the flat parameter map a caller must send, so a caller composes a query as data rather
 * than as a string. A root condition takes the shorthand `filter[path]=value`, the form JSON:API recommends, in three
 * cases: an `equals` on one comma-free value, or an `in` of two or more comma-free items written as a comma list -
 * one `in` item stays long, since a lone shorthand value reads back as `equals`. Every other condition takes the long
 * form, which alone carries an operator and a `memberOf` - and so does a later root condition on a field the
 * shorthand already named, and any condition whose value holds a literal comma, which the shorthand would otherwise
 * split.
 *
 * The query is one a client writes against the permit list `P`, or one the guard already answered under `P` and a
 * gateway forwards. A forwarded guarded collection query carries `P`, so `renderCollectionQuery(guarded)` infers it.
 * Name `P` explicitly for a query a client writes as a literal, and for a forwarded guarded resource query
 * (`renderCollectionQuery<typeof permits>(guardResourceQuery(query, permits))`): neither carries it, and without it no
 * field, operator or value compiles.
 */
export function renderCollectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string>;
export function renderCollectionQuery<P extends CollectionQueryPermits, L = unknown>(
  // A `P` left to inference falls back to the wide constraint, under which this shape takes any name as text.
  query: CollectionQueryPermits extends P ? never : PermittedCollectionQuery<L, P>,
): Record<string, string>;
export function renderCollectionQuery(query: object): Record<string, string> {
  // Both overloads are conditional types over an unresolved `P`, which the checker cannot show to be renderable.
  return renderQueryParams(query as RenderableCollectionQuery<unknown>);
}
