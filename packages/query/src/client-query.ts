import type { input, output, ZodType } from 'zod';

/** Counts a depth down by one; `ClientFilterNode` types no group once it reaches 0 or 1. */
type Down = [never, 0, 1, 2, 3, 4];

/** A permit list without `maxDepth` accepts any depth at runtime; the type stops at four levels to bound its cost. */
type UNBOUNDED_DEPTH = 5;

/** The filterable fields a permit list declares, keyed by path. */
export type FilterableOf<P> = P extends { readonly filterable?: infer F } ? NonNullable<F> : Record<never, never>;

/** The paths a permit list lets a client sort by. */
export type SortableOf<P> = P extends { readonly sortable?: readonly (infer S extends string)[] } ? S : never;

/**
 * A literal `maxDepth`, or the bounded default where the permit list declares none, a wide `number`, or a literal past
 * what `Down` counts. Groups are typed at most four levels deep, even where the guard allows more.
 */
type DepthOf<P> = P extends { readonly maxDepth: infer D extends number }
  ? number extends D
    ? UNBOUNDED_DEPTH
    : `${D}` extends keyof Down
      ? D
      : UNBOUNDED_DEPTH
  : UNBOUNDED_DEPTH;

type OperatorsOf<P, F extends keyof FilterableOf<P>> = FilterableOf<P>[F] extends {
  readonly operators: readonly (infer Op extends string)[];
}
  ? Op
  : never;

type TypeOf<P, F extends keyof FilterableOf<P>> = FilterableOf<P>[F] extends { readonly type: infer T extends ZodType }
  ? T
  : undefined;

/** The domain value a field compares: the output of its declared type, or the text itself where it declares none. */
type DomainValue<P, F extends keyof FilterableOf<P>> = TypeOf<P, F> extends ZodType ? output<TypeOf<P, F>> : string;

/** What the wire carries for one value of a field: the input of its declared type, text where that is not text. */
export type WireValueOf<P, F extends keyof FilterableOf<P>> =
  TypeOf<P, F> extends ZodType ? (input<TypeOf<P, F>> extends string ? input<TypeOf<P, F>> : string) : string;

/** The shape an operator's value takes, which is the executor's vocabulary. */
type ValueFor<Op, V> = Op extends 'in' | 'notIn'
  ? readonly V[]
  : Op extends 'between' | 'notBetween'
    ? { readonly from?: V; readonly to?: V }
    : Op extends 'isNull' | 'isNotNull'
      ? never
      : V;

/** One condition, discriminated on `field`, whose operator and value are those the permit list grants that field. */
export type ClientFilterCondition<P> = {
  [F in keyof FilterableOf<P> & string]: {
    [Op in OperatorsOf<P, F>]: [ValueFor<Op, DomainValue<P, F>>] extends [never]
      ? { readonly field: F; readonly operator: Op; readonly value?: undefined }
      : { readonly field: F; readonly operator: Op; readonly value: ValueFor<Op, DomainValue<P, F>> };
  }[OperatorsOf<P, F>];
}[keyof FilterableOf<P> & string];

/** A node at a depth: a condition, or a group while the permit list's `maxDepth` leaves room for its children. */
export type ClientFilterNode<P, Depth extends number> =
  | ClientFilterCondition<P>
  | (Depth extends 0 | 1
      ? never
      : { readonly conjunction: 'and' | 'or'; readonly children: readonly ClientFilterNode<P, Down[Depth]>[] });

/** One order a client asks for, over a path the permit list declares sortable. */
export interface ClientSortField<P> {
  readonly field: SortableOf<P>;
  readonly direction: 'asc' | 'desc';
}

type FieldsOf<P> = P extends { readonly fields?: infer F } ? NonNullable<F> : Record<never, never>;
type ComputedOf<P> = P extends { readonly computed?: infer C } ? NonNullable<C> : Record<never, never>;
type NamesIn<M, T> = T extends keyof M
  ? M[T] extends readonly (infer N extends string)[]
    ? N
    : keyof M[T] & string
  : never;

/** A sparse fieldset per permitted type; a computed name is one a client may ask for. */
export type ClientFieldsets<P> = {
  readonly [T in (keyof FieldsOf<P> | keyof ComputedOf<P>) & string]?: readonly (
    | NamesIn<FieldsOf<P>, T>
    | NamesIn<ComputedOf<P>, T>
  )[];
};

/** The relationship paths a permit list lets a client include. */
export type ClientInclude<P> = P extends { readonly include?: readonly (infer I extends string)[] } ? I : never;

/** The filter list a depth allows: at `maxDepth: 0` the guard refuses every condition, so only an empty list compiles. */
type ClientFilter<P> = DepthOf<P> extends 0 ? readonly never[] : readonly ClientFilterNode<P, DepthOf<P>>[];

/**
 * The query a client writes against a permit list `P`, declared `as const`. A plain object literal not declared `as
 * const` widens its operators to `string`, which gives a permissive condition: any operator compiles on its fields. A
 * list annotated with the wide `CollectionQueryPermits` gives no condition a client can write.
 */
export interface ClientCollectionQuery<P> {
  readonly filter?: ClientFilter<P>;
  readonly sort?: readonly ClientSortField<P>[];
  readonly fields?: ClientFieldsets<P>;
  readonly include?: readonly ClientInclude<P>[];
  readonly offset?: number;
  readonly limit?: number;
}

/** The paths a shorthand `filter[path]=value` may name: those granting `equals`. */
export type EqualsPathOf<P> = {
  [F in keyof FilterableOf<P> & string]: 'equals' extends OperatorsOf<P, F> ? F : never;
}[keyof FilterableOf<P> & string];

/** The paths a shorthand `filter[path]=...` may name: those granting `equals` or `in`. */
export type ShorthandPathOf<P> = {
  [F in keyof FilterableOf<P> & string]: [Extract<OperatorsOf<P, F>, 'equals' | 'in'>] extends [never] ? never : F;
}[keyof FilterableOf<P> & string];

/** What a shorthand key carries: one wire value, or a comma list of them where `in` is granted. */
export type ShorthandValueOf<P, F extends keyof FilterableOf<P>> =
  'in' extends OperatorsOf<P, F> ? WireValueOf<P, F> | `${WireValueOf<P, F>},${string}` : WireValueOf<P, F>;
