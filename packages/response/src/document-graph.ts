import type { ZodObject } from 'zod';
import type { RelatedResource } from './relationship.js';

/** Counts a depth down by one; index 0 is where a walk stops. */
type Down = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

type NoMembers = Record<never, never>;

/**
 * A resource's relationship map. One declaring none carries `Record<string, never>`, whose keys are every string, so
 * it is read as having no keys at all.
 */
type RelationshipsOf<R> = R extends { readonly relationships: infer M }
  ? [M[keyof M]] extends [never]
    ? NoMembers
    : M
  : NoMembers;
type RelatedOf<D> = D extends { readonly related: () => infer X } ? X : never;
type TypeOf<X> = X extends { readonly type: infer T extends string } ? T : never;
type AttributesOf<X> = X extends { readonly attributes: ZodObject<infer S> } ? S : NoMembers;

/** True where an edge was declared against the wide `RelatedResource`, which knows no type name. */
type IsWide<X> = string extends TypeOf<X> ? true : false;

/**
 * Every dotted relationship path from `R`, at most `Depth` relationships long. A path never revisits a type,
 * which is the rule `declaredDocumentShape` walks by, and a wide edge contributes its own name and nothing below.
 *
 * It names a resource's relationship paths, not the drizzle relation paths `@zeroxsolutions/db` exports under the same
 * name `IncludePath`; a module importing both must alias one.
 */
export type IncludePath<R, Depth extends number = 3, Seen extends string = TypeOf<R>> = Depth extends 0
  ? never
  : {
      [K in keyof RelationshipsOf<R> & string]: RelatedOf<RelationshipsOf<R>[K]> extends infer X
        ? IsWide<X> extends true
          ? K
          : TypeOf<X> extends Seen
            ? never
            : K | `${K}.${IncludePath<X, Down[Depth], Seen | TypeOf<X>>}`
        : never;
    }[keyof RelationshipsOf<R> & string];

/** The resources those paths reach, `R` first. A wide edge reaches nothing a type could name. */
export type ReachableResource<R, Depth extends number = 3, Seen extends string = TypeOf<R>> =
  | R
  | (Depth extends 0
      ? never
      : {
          [K in keyof RelationshipsOf<R> & string]: RelatedOf<RelationshipsOf<R>[K]> extends infer X
            ? IsWide<X> extends true
              ? never
              : TypeOf<X> extends Seen
                ? never
                : ReachableResource<X, Down[Depth], Seen | TypeOf<X>>
            : never;
        }[keyof RelationshipsOf<R> & string]);

/** The type names a document rooted at `R` can carry. */
export type ReachableType<R, Depth extends number = 3> = TypeOf<ReachableResource<R, Depth>>;

/** What a fieldset of `X` may name: its attributes and its relationships, which the standard calls its fields. */
export type FieldName<X> = (keyof AttributesOf<X> | keyof RelationshipsOf<X>) & string;

/** A sparse fieldset per reachable type. */
export type Fieldsets<R, Depth extends number = 3> = {
  [X in ReachableResource<R, Depth> as TypeOf<X>]?: readonly FieldName<X>[];
};

/** What `declaredDocumentShape` answers, typed off the same graph. */
export interface TypedDocumentShape<R, Depth extends number> {
  /** Every reachable type with the fields it publishes: its attribute names, then its relationship names. */
  fields: { [X in ReachableResource<R, Depth> as TypeOf<X>]: FieldName<X>[] };
  /** Every relationship path from the root, dotted for a nested one. */
  include: IncludePath<R, Depth>[];
}

/** A resource as far as the graph types care; `RelatedResource` already is one. */
export type GraphRoot = RelatedResource<never>;
