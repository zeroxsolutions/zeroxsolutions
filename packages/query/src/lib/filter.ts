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
