/** A group joining child nodes by one conjunction. */
export interface FilterTreeGroup<Leaf> {
  conjunction: 'and' | 'or';
  children: FilterTree<Leaf>[];
}

/** A filter tree node: a group, or a leaf in the vocabulary of whoever executes the filter. */
export type FilterTree<Leaf> = Leaf | FilterTreeGroup<Leaf>;

/** A condition as the wire states it, before a caller's schema gives its value a type. */
export interface RawFilterCondition {
  field: string;
  operator: string;
  value: unknown;
  /** The query key this condition was read from, which a refusal names. */
  parameter?: string;
  /** Read from `filter[<name>]=...`, which carries no operator of its own. */
  shorthand?: boolean;
}

/** Bounds on the tree a caller may ask for - an unbounded one is work an anonymous caller can order. */
export interface FilterTreeBounds {
  maxDepth?: number;
  maxNodes?: number;
}
