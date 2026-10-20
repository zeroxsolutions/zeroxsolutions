/** Counts a depth down by one; index 0 is where a walk stops. */
type Down = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

type Leaf = string | number | boolean | bigint | symbol | null | undefined | Date;

/** A list steps into its element, which is what a dotted path addresses on a list (the Drupal convention). */
type Element<T> = T extends readonly (infer E)[] ? E : T;

/**
 * Keys present on every member of a union, so a discriminated union offers its discriminant and shared members. A key
 * only some members hold is not a path: `permitsFor` refuses it at runtime for the same reason.
 */
type SharedKeys<T> = keyof T & string;

/**
 * Every dotted path into `T`, at most `Depth` segments. A path is what a filter, a sort and a permit list name a
 * published attribute by; the depth only bounds how much work the type checker does.
 */
export type AttributePath<T, Depth extends number = 3> = Depth extends 0
  ? never
  : Element<NonNullable<T>> extends infer U
    ? U extends Leaf
      ? never
      : {
          [K in SharedKeys<U>]-?:
            | K
            | (AttributePath<U[K], Down[Depth]> extends infer S extends string ? `${K}.${S}` : never);
        }[SharedKeys<U>]
    : never;

/** The type a path addresses, a list unwrapped to its element: a condition compares one element at a time. */
export type AttributeValue<T, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? AttributeValue<Element<NonNullable<T>>[Head & keyof Element<NonNullable<T>>], Rest>
  : Element<NonNullable<Element<NonNullable<T>>[P & keyof Element<NonNullable<T>>]>>;
