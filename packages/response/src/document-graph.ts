import type { output, ZodObject, ZodType } from 'zod';
import type { Meta, RelationshipLinks, ResourceIdentifier } from './primitives.js';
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

/** The id a resource declared, or any text where it declared none. */
export type IdOf<X> = X extends { readonly id: infer S extends ZodType } ? output<S> & string : string;

/** True where an edge was declared against the wide `RelatedResource`, which knows no type name. */
type IsWide<X> = string extends TypeOf<X> ? true : false;

/**
 * Every dotted relationship path from `R`, at most `Depth` relationships long. A path never revisits a type,
 * which is the rule `declaredDocumentShape` walks by, and a wide edge contributes its own name and nothing below.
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

/**
 * What a fieldset of `X` may name: its attributes and its relationships, which the standard calls its fields. A
 * conditional, so a route's emitted declaration spells the names and never `X`'s whole graph.
 */
export type FieldName<X> = X extends unknown ? (keyof AttributesOf<X> | keyof RelationshipsOf<X>) & string : never;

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

/** A to-one relationship's linkage: one identifier of type `T` under id `I`, or `null`. */
export interface ToOneLinkage<T extends string, I extends string> {
  data?: { type: T; id: I } | null;
  links?: RelationshipLinks;
  meta?: Meta;
}

/** A to-many relationship's linkage: identifiers of type `T` under id `I`. */
export interface ToManyLinkage<T extends string, I extends string> {
  data?: { type: T; id: I }[];
  links?: RelationshipLinks;
  meta?: Meta;
}

/** A relationship whose cardinality the declaration does not carry as a literal. */
export interface ToAnyLinkage<T extends string, I extends string> {
  data?: { type: T; id: I } | { type: T; id: I }[] | null;
  links?: RelationshipLinks;
  meta?: Meta;
}

/** A relationship of a resource that declares none, as another server may still send it: any type, any id. */
export interface FreeLinkage {
  data?: ResourceIdentifier | ResourceIdentifier[] | null;
  links?: RelationshipLinks;
  meta?: Meta;
}

/**
 * One relationship's linkage, typed by the resource it points at and its cardinality. Built from the type name and id
 * alone, so a declaration emitted for a route spells the linkage and never the related resource's whole graph.
 */
type LinkageOf<D> = D extends { readonly cardinality: 'many' }
  ? ToManyLinkage<TypeOf<RelatedOf<D>>, IdOf<RelatedOf<D>>>
  : D extends { readonly cardinality: 'one' }
    ? ToOneLinkage<TypeOf<RelatedOf<D>>, IdOf<RelatedOf<D>>>
    : ToAnyLinkage<TypeOf<RelatedOf<D>>, IdOf<RelatedOf<D>>>;

/**
 * A resource object's `relationships`: one member per relationship `X` declares. A resource declaring none keeps the
 * standard's free-form member, since its documents carry none to type. A conditional, so it resolves before a
 * declaration is emitted rather than naming `X`.
 */
export type LinkagesOf<X> = [keyof RelationshipsOf<X>] extends [never]
  ? Record<string, FreeLinkage>
  : { [K in keyof RelationshipsOf<X>]?: LinkageOf<RelationshipsOf<X>[K]> };

/** A resource as far as the graph types care; `RelatedResource` already is one. */
export type GraphRoot = RelatedResource<never>;
