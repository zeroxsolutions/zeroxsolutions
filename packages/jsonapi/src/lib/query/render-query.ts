import type { FilterTree, FilterTreeGroup } from './filter.js';
import type { SortField } from './sort.js';

/** A query as data, ready to be rendered into the flat map a caller must send. */
export interface RenderableJsonApiQuery<Leaf = unknown> {
  offset?: number;
  limit?: number;
  sort?: readonly SortField[];
  filter?: readonly FilterTree<Leaf>[];
  fields?: Readonly<Record<string, readonly string[]>>;
  include?: readonly string[];
}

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

/**
 * Emits every node depth-first, so siblings keep their order and a child is written after the group
 * it names. Labels are positional and carry no meaning - parsing resolves them away.
 */
function renderNodes(
  nodes: readonly FilterTree<unknown>[],
  parent: string | undefined,
  into: Record<string, string>,
  counter: { next: number },
): void {
  for (const node of nodes) {
    const label = `f${counter.next++}`;
    if (isGroup(node)) {
      into[`filter[${label}][group][conjunction]`] = node.conjunction;
      if (parent !== undefined) into[`filter[${label}][group][memberOf]`] = parent;
      renderNodes(node.children, label, into, counter);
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
 * Renders a query object into the flat parameter map a caller must send, so a service-to-service
 * caller composes a query as data rather than as a string. Parsing the result with the declaration
 * it was built for yields the object it came from.
 *
 * The long form is used for every condition, including ones the shorthand could express: the
 * shorthand cannot carry an operator or a `memberOf`, so one form renders every case.
 */
export function renderJsonApiQuery<Leaf>(
  query: RenderableJsonApiQuery<Leaf>,
): Record<string, string> {
  const rendered: Record<string, string> = {};

  if (query.offset !== undefined) rendered['page[offset]'] = String(query.offset);
  if (query.limit !== undefined) rendered['page[limit]'] = String(query.limit);

  if (query.sort?.length) {
    rendered['sort'] = query.sort
      .map(({ field, direction }) => (direction === 'desc' ? `-${field}` : field))
      .join(',');
  }

  if (query.filter?.length) renderNodes(query.filter, undefined, rendered, { next: 0 });

  for (const [type, names] of Object.entries(query.fields ?? {})) {
    rendered[`fields[${type}]`] = names.join(',');
  }

  if (query.include?.length) rendered['include'] = query.include.join(',');

  return rendered;
}
