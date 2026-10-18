import type { ZodType } from 'zod';
import type { FilterTreeBounds } from './filter.js';

/** The page size a permit list with no `maxLimit` is capped at, by the parser and in the published schema. */
export const DEFAULT_MAX_LIMIT = 100;

/** The page size a permit list with no `defaultLimit` reads, by the parser and in the published schema. */
export const DEFAULT_LIMIT = 20;

/** Defaults and caps applied when resolving a page window. */
export interface PaginationBounds {
  defaultLimit?: number;
  maxLimit?: number;
}

/** What a client may ask of one attribute. */
export interface FilterableField<Op extends string = string> {
  /**
   * Operators permitted here, granted one at a time rather than per field: they differ in what they leak - `equals`
   * on a code answers one guess, `contains` answers a prefix at a time.
   */
  operators: readonly Op[];
  /** The type this field holds. Wire values are text or loose JSON until this reads them. */
  type?: ZodType;
  /**
   * Filter paths that must stand beside this one as siblings in the same `and` group, the implicit root included. An
   * amount compared without its currency compares two units, so the guard refuses the leaf instead.
   */
  requires?: readonly string[];
}

declare const declaredBy: unique symbol;

/**
 * A filterable entry `permitsFor` answered. The brand is a type only: a hand-typed entry lacks it, which is what keeps
 * a name the document never publishes (`'ratePlans.refundable'`) out of a schema.
 */
export interface DeclaredFilter<Op extends string = string> extends FilterableField<Op> {
  readonly [declaredBy]: 'permitsFor';
}

/**
 * What a computed attribute is computed from: the columns and the relations a read loads for it, whatever fieldset the
 * client sent. A relation given no `columns` loads whatever else asks of it, and every column where nothing does.
 */
export interface ComputedRead {
  columns?: readonly string[];
  relations?: Readonly<Record<string, ComputedRead>>;
}

/**
 * A relation of a resource as its store declares it: the type its fieldset is keyed by, the key that is its linkage,
 * and its own relations, for a path walked further in.
 */
export interface RelationTarget {
  readonly type: string;
  readonly primaryKey: readonly string[];
  readonly relations: Readonly<Record<string, RelationTarget>>;
}

/**
 * The computed names of one type: listed, where only the guard and the document read them, or each mapped to the read
 * it is computed from, where the service that loads the rows declares them.
 */
export type ComputedFields = readonly string[] | Readonly<Record<string, ComputedRead>>;

/** The names a {@link ComputedFields} entry computes, whichever way it was declared. */
export function computedNames(computed: ComputedFields | undefined): readonly string[] {
  if (computed === undefined) return [];
  return Array.isArray(computed) ? computed : Object.keys(computed);
}

/**
 * What a client may address on a READ-ONE - the two families that shape one document, never how a client writes them
 * down, so this declaration outlives any change to the spelling.
 *
 * A collection permits these on top of its own, which is why they are declared here and extended below rather than
 * copied: a resource type gaining an attribute must not become selectable on one endpoint and not the other.
 */
export interface ResourceQueryPermits {
  /**
   * Field names a client may request per resource type. A type listed here that a query names no fieldset for is read
   * under this whole list, so a field left out of it is never selected.
   */
  fields?: Readonly<Record<string, readonly string[]>>;
  /**
   * Fields per type that the endpoint computes on every read rather than selects - a client may name them in a
   * fieldset, and the guarded query never carries them. Mapped to a {@link ComputedRead}, each loads that read.
   */
  computed?: Readonly<Record<string, ComputedFields>>;
  /** Relationship paths a client may include. Each included resource is its own authorization decision. */
  include?: readonly string[];
  /** The type the read starts from, whose fieldset its root columns come from. */
  type?: string;
  /** The root type's relations, each with the type it reaches, as the store declares them. */
  relationships?: Readonly<Record<string, RelationTarget>>;
  /**
   * Relations per type published as an attribute rather than a relationship: they load the columns their own type's
   * fieldset names, with no linkage, and are never included.
   */
  facets?: Readonly<Record<string, readonly string[]>>;
}

/**
 * What a client may address on a collection read - what may be filtered, sorted, selected and included, never how a
 * client writes it down: a product can change how its clients spell a filter without touching what they may filter on.
 *
 * `Field` and `Op` default to `string`, which checks nothing. Bind them - the row's key union turns every collection
 * read naming a dropped column red, and the executor's operator union makes a typo a compile error rather than a `400`
 * nobody sees until a client sends that filter.
 */
export interface CollectionQueryPermits<
  FilterItem extends ZodType = ZodType,
  Field extends string = string,
  Op extends string = string,
> extends PaginationBounds,
    FilterTreeBounds,
    ResourceQueryPermits {
  /** Attribute names a client may sort by. */
  sortable?: readonly Field[];
  /** Filter paths an order needs in the root `and` group - a price ordered with no currency orders two units. */
  sortRequires?: Readonly<Partial<Record<Field, readonly Field[]>>>;
  /** Attributes a client may filter, each with the operators it permits. */
  filterable?: Readonly<Partial<Record<Field, FilterableField<Op>>>>;
  /** Schema every condition must satisfy - the operator vocabulary is the executor's, so pass the executor's schema. */
  filterItem?: FilterItem;
}
