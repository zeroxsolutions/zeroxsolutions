import {
  MalformedQueryParam,
  parseBracketFamily,
  type BracketBranch,
  type BracketNode,
} from './query-params.js';

/** A group joining child nodes by one conjunction. */
export interface FilterTreeGroup<Leaf> {
  conjunction: 'and' | 'or';
  children: FilterTree<Leaf>[];
}

/**
 * A node of a filter tree, generic in its leaf. The leaf stays open because this package never names
 * an operator: the vocabulary belongs to whoever executes the filter, and the standard leaves `filter`
 * semantics undefined on purpose.
 */
export type FilterTree<Leaf> = Leaf | FilterTreeGroup<Leaf>;

/** A condition as the wire states it, before a caller's schema gives its value a type. */
export interface RawFilterCondition {
  field: string;
  operator: string;
  value: unknown;
}

/** Bounds on the tree a caller may ask for - an unbounded one is work an anonymous caller can order. */
export interface FilterTreeBounds {
  maxDepth?: number;
  maxNodes?: number;
}

const CONJUNCTIONS = new Set(['and', 'or']);

/** What the shorthand `filter[field]=value` means, in the vocabulary the executor already uses. */
const SHORTHAND_OPERATOR = 'equals';

const isBranch = (node: BracketNode | undefined): node is BracketBranch =>
  typeof node === 'object' && node !== null;

const isGroup = <Leaf>(node: FilterTree<Leaf>): node is FilterTreeGroup<Leaf> =>
  typeof node === 'object' && node !== null && 'conjunction' in node;

function asString(node: BracketNode | undefined, parameter: string, what: string): string {
  if (typeof node !== 'string') throw new MalformedQueryParam(parameter, `${what} must be a value`);
  return node;
}

/**
 * A `value` may be a scalar, an indexed list (`value[0]`, `value[1]`) or a named pair
 * (`value[from]`, `value[to]`). The list is indexed rather than a repeated `value[]` because a flat
 * map cannot carry the same key twice.
 */
function readValue(node: BracketNode | undefined): unknown {
  if (!isBranch(node)) return node;
  const keys = Object.keys(node);
  return keys.every((key, index) => key === String(index)) ? keys.map((key) => node[key]) : node;
}

interface PendingGroup {
  group: FilterTreeGroup<RawFilterCondition>;
  memberOf: string | undefined;
}

function readCondition(label: string, node: BracketBranch): RawFilterCondition {
  const parameter = `filter[${label}][condition]`;
  const path = node['path'];
  if (path === undefined) throw new MalformedQueryParam(parameter, 'a condition needs a `path`');
  return {
    field: asString(path, parameter, '`path`'),
    operator:
      node['operator'] === undefined
        ? SHORTHAND_OPERATOR
        : asString(node['operator'], parameter, '`operator`'),
    value: readValue(node['value']),
  };
}

function readGroup(label: string, node: BracketBranch): FilterTreeGroup<RawFilterCondition> {
  const parameter = `filter[${label}][group]`;
  const conjunction = node['conjunction'];
  if (conjunction === undefined) {
    throw new MalformedQueryParam(parameter, 'a group needs a `conjunction`');
  }
  const value = asString(conjunction, parameter, '`conjunction`');
  if (!CONJUNCTIONS.has(value)) {
    throw new MalformedQueryParam(parameter, `"${value}" is not a conjunction`);
  }
  return { conjunction: value as 'and' | 'or', children: [] };
}

function readMemberOf(node: BracketBranch, parameter: string): string | undefined {
  const memberOf = node['memberOf'];
  return memberOf === undefined ? undefined : asString(memberOf, parameter, '`memberOf`');
}

/** The child list a node joins - the implicit root, or a group that must already be declared. */
function childrenOf(
  memberOf: string | undefined,
  groups: Map<string, PendingGroup>,
  root: FilterTree<RawFilterCondition>[],
): FilterTree<RawFilterCondition>[] {
  if (memberOf === undefined) return root;
  const parent = groups.get(memberOf);
  if (!parent) throw new MalformedQueryParam(`filter[${memberOf}]`, 'no such group is declared');
  return parent.group.children;
}

function assertAcyclic(groups: Map<string, PendingGroup>): void {
  for (const label of groups.keys()) {
    const seen = new Set<string>([label]);
    let parent = groups.get(label)?.memberOf;
    while (parent !== undefined) {
      if (seen.has(parent)) {
        throw new MalformedQueryParam(`filter[${label}][group]`, 'a group is its own ancestor');
      }
      seen.add(parent);
      parent = groups.get(parent)?.memberOf;
    }
  }
}

function assertBounds(
  nodes: readonly FilterTree<RawFilterCondition>[],
  bounds: FilterTreeBounds,
  depth: number,
  counted: { total: number },
): void {
  if (bounds.maxDepth !== undefined && nodes.length > 0 && depth > bounds.maxDepth) {
    throw new MalformedQueryParam('filter', `a filter tree may not nest past ${bounds.maxDepth}`);
  }
  for (const node of nodes) {
    counted.total += 1;
    if (bounds.maxNodes !== undefined && counted.total > bounds.maxNodes) {
      throw new MalformedQueryParam(
        'filter',
        `a filter tree may not carry more than ${bounds.maxNodes} nodes`,
      );
    }
    if (isGroup(node)) assertBounds(node.children, bounds, depth + 1, counted);
  }
}

/**
 * Parses the reserved `filter` family into a tree, following the convention the Drupal JSON:API
 * module deployed: a shorthand `filter[field]=value`, and a long form whose labelled conditions and
 * groups join through `memberOf`. The base standard reserves `filter` and defines nothing inside it,
 * so a convention has to be borrowed rather than invented; this is the one with an installed base.
 *
 * A node naming no group belongs to an implicit root group whose conjunction is `and`.
 *
 * @param raw - the flat query-string map
 * @param bounds - depth and node caps
 * @throws {@link MalformedQueryParam} on an unreadable shape, an undeclared group, a cycle, or a bound
 */
export function parseFilterTree(
  raw: Record<string, string | undefined>,
  bounds: FilterTreeBounds = {},
): FilterTree<RawFilterCondition>[] {
  const entries = parseBracketFamily(raw, 'filter');
  const root: FilterTree<RawFilterCondition>[] = [];
  const groups = new Map<string, PendingGroup>();
  const declared: Array<{ node: FilterTree<RawFilterCondition>; memberOf: string | undefined }> = [];

  for (const [label, node] of Object.entries(entries)) {
    if (!isBranch(node)) {
      declared.push({
        node: { field: label, operator: SHORTHAND_OPERATOR, value: node },
        memberOf: undefined,
      });
      continue;
    }
    const group = node['group'];
    const condition = node['condition'];
    if (isBranch(group)) {
      const pending: PendingGroup = {
        group: readGroup(label, group),
        memberOf: readMemberOf(group, `filter[${label}][group]`),
      };
      groups.set(label, pending);
      declared.push({ node: pending.group, memberOf: pending.memberOf });
    } else if (isBranch(condition)) {
      declared.push({
        node: readCondition(label, condition),
        memberOf: readMemberOf(condition, `filter[${label}][condition]`),
      });
    } else {
      throw new MalformedQueryParam(`filter[${label}]`, 'expected a `condition` or a `group`');
    }
  }

  assertAcyclic(groups);
  // One pass in declaration order, after every group is known - so a node may name a group the query
  // string declared later, and siblings keep the order the caller wrote them in.
  for (const { node, memberOf } of declared) {
    childrenOf(memberOf, groups, root).push(node);
  }

  assertBounds(root, bounds, 1, { total: 0 });
  return root;
}
