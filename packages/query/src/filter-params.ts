import type { FilterTree, FilterTreeGroup, RawFilterCondition } from './filter.js';
import { MalformedQueryParam, parseBracketFamily, type BracketBranch, type BracketNode } from './bracket-params.js';

const CONJUNCTIONS = new Set(['and', 'or']);

/**
 * What `filter[field]=value` means where the shorthand carries one value - the one operator this package names for
 * it, since that wire form carries none. A comma-separated list instead reads as `in` (see `parseFilterTree`).
 */
const SHORTHAND_OPERATOR = 'equals';

const isBranch = (node: BracketNode | undefined): node is BracketBranch => typeof node === 'object' && node !== null;

function asString(node: BracketNode | undefined, parameter: string, what: string): string {
  if (typeof node !== 'string') throw new MalformedQueryParam(parameter, `${what} must be a value`);
  return node;
}

/**
 * A `value` may be a scalar, an indexed list (`value[0]`, `value[1]`) or a named pair (`value[from]`, `value[to]`).
 * The list is indexed rather than a repeated `value[]` because a flat map cannot carry the same key twice.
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
    operator: node['operator'] === undefined ? SHORTHAND_OPERATOR : asString(node['operator'], parameter, '`operator`'),
    value: readValue(node['value']),
    parameter: `filter[${label}]`,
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

/**
 * Parses the reserved `filter` family into a tree, following the convention the Drupal JSON:API module deployed: a
 * shorthand `filter[field]=value`, and a long form whose labelled conditions and groups join through `memberOf`. The
 * base standard reserves `filter` and defines nothing inside it, so a convention is borrowed rather than invented, and
 * this is the one with an installed base. A node naming no group joins an implicit root whose conjunction is `and`.
 *
 * The shorthand's one value reads as `equals`; a comma-separated list instead reads as `in`, one item per value - the
 * long form is unaffected, since a labelled `condition[value]` is never split on a comma.
 *
 * @throws {@link MalformedQueryParam} on an unreadable shape, an undeclared group, or a cycle
 */
export function parseFilterTree(raw: Record<string, string | undefined>): FilterTree<RawFilterCondition>[] {
  const entries = parseBracketFamily(raw, 'filter');
  const root: FilterTree<RawFilterCondition>[] = [];
  const groups = new Map<string, PendingGroup>();
  const declared: Array<{ node: FilterTree<RawFilterCondition>; memberOf: string | undefined }> = [];

  for (const [label, node] of Object.entries(entries)) {
    if (!isBranch(node)) {
      const parameter = `filter[${label}]`;
      const items = node.split(',');
      declared.push({
        node:
          items.length > 1
            ? { field: label, operator: 'in', value: items, parameter, shorthand: true }
            : { field: label, operator: SHORTHAND_OPERATOR, value: node, parameter, shorthand: true },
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
  // One pass in declaration order, after every group is known, so a node may name a group the query declared later.
  for (const { node, memberOf } of declared) {
    childrenOf(memberOf, groups, root).push(node);
  }

  return root;
}
