import { z } from 'zod';
import type { ZodObject, ZodType } from 'zod';
import { metaSchema, relationshipLinksSchema, resourceIdentifierSchema } from './primitives.js';
import type { LoadedRows, RequestedDocumentShape, ResourceSerializer, Row } from './serialize.js';

/**
 * Loads the rows of one relationship whose service is not the one answering this document.
 *
 * It is called ONCE per document, with every id the page carries for that relationship, deduplicated
 * and in no order, so a page of fifty rows costs one call and not fifty. It runs only where the
 * request's `include` names the relationship.
 *
 * @param ids - the ids to read; never empty, and each one appears once
 * @param context - what the serialize call was handed, which is how a load reaches THIS request's client
 * @returns the rows, in any order; an id it answers no row for keeps its identifier and is not included
 * @throws whatever the call upstream throws, which leaves `serialize` unchanged for the route to map
 */
export interface RelationshipLoader<C> {
  (ids: readonly string[], context: C): Promise<readonly Row[]>;
}

/** What a relationship declares beyond the resource it points at and how to read it off a row. */
export interface RelationshipOptions<C> {
  /** Loads the related rows; declared where another service holds them, and left out where the row carries them. */
  readonly load: RelationshipLoader<C>;
}

/**
 * The context argument a serialize call takes, which is the argument list and not the context itself.
 *
 * A resource no relationship of which declares a loader takes none. One that reaches a loader takes
 * that loader's own context, and the call does not compile without it.
 */
export type LoadContextArguments<C> = unknown extends C ? [context?: undefined] : [context: C];

/** The context a serialize call was handed, for the load pass to give the loaders. */
export function loadContext<C>(contextArguments: LoadContextArguments<C>): C {
  // A conditional tuple's element does not narrow back to `C`, and this is the one place that reads it.
  return contextArguments[0] as C;
}

/** What a relationship needs from the resource it points at, so this module never imports the descriptor. */
export interface RelatedResource<C = unknown> {
  readonly type: string;
  /** This type's id as the wire carries it, which every linkage and included object naming the type is held to. */
  readonly id: ZodType<string, string>;
  readonly relationships: Readonly<Record<string, RelationshipDef<C>>>;
  /** This type's declared attributes - the keys are the projection, so they are also what a fieldset may name. */
  readonly attributes: ZodObject;
  /** This type's resource object schema - what a document validates its `data` and `included` against. */
  readonly resourceObject: ZodType;
  /** This type's row codec, where it declares one: the rows its loaders answer are encoded through it. */
  readonly row?: ZodType | undefined;
  /**
   * This type's serializer under one request, which is what carries a sparse fieldset into `included`.
   *
   * @param loaded - one document's loaded rows; a serializer built over them serves that document alone
   */
  serializerFor(requested?: RequestedDocumentShape, loaded?: LoadedRows): ResourceSerializer;
}

/** The context a related resource's loaders run under, read off the resource so a caller never spells it. */
export type ContextOf<R> = R extends RelatedResource<infer C> ? C : unknown;

/** A relationship: the resource it points at, how many, how to read it off a row, and who loads it. */
export interface RelationshipDef<C = unknown, R extends RelatedResource<never> = RelatedResource<C>> {
  readonly cardinality: 'one' | 'many';
  /** A thunk, so two resources may name each other without a module-evaluation cycle. */
  readonly related: () => R;
  /** Reads the related row(s) off the primary row, or the related id(s) where a loader is declared. */
  readonly read: (row: Row) => unknown;
  /** Absent where the primary row already carries the related rows. */
  readonly load?: RelationshipLoader<C>;
}

/**
 * Declares a to-one relationship - its `data` is a single identifier, or null.
 *
 * The context is inferred from the loader and from the related resource. An explicit `toOne<Ctx>(...)`
 * would stop TypeScript inferring the related resource, which then widens and drops every literal below it.
 *
 * Its cardinality is the literal 'one', so a request document typed off the declaration tells a to-one from a to-many.
 */
export function toOne<const R extends RelatedResource<never>, C = ContextOf<R>>(
  related: () => R,
  read: (row: Row) => unknown,
  options?: RelationshipOptions<C>,
): RelationshipDef<NoInfer<C>, R> & { readonly cardinality: 'one' } {
  return { cardinality: 'one', related, read, load: options?.load };
}

/** Declares a to-many relationship - its `data` is an array of identifiers. The context is inferred as for `toOne`. */
export function toMany<const R extends RelatedResource<never>, C = ContextOf<R>>(
  related: () => R,
  read: (row: Row) => unknown,
  options?: RelationshipOptions<C>,
): RelationshipDef<NoInfer<C>, R> & { readonly cardinality: 'many' } {
  return { cardinality: 'many', related, read, load: options?.load };
}

/**
 * The linkage schema for one relationship, pinned to the related `type` and to that type's declared id, so a wrong type
 * or another type's id fails the parse.
 */
export function relationshipSchema<C>(def: RelationshipDef<C>): ZodType {
  const related = def.related();
  const identifier = resourceIdentifierSchema.extend({ type: z.literal(related.type), id: related.id });
  return z
    .object({
      data: (def.cardinality === 'one' ? identifier.nullable() : z.array(identifier)).optional(),
      links: relationshipLinksSchema.optional(),
      meta: metaSchema.optional(),
    })
    .refine((relationship) => Object.keys(relationship).length > 0, {
      message: 'A relationship object carries links, data or meta.',
    });
}

/** The `relationships` member for a whole resource - one key per declaration, absent when it declares none. */
export function relationshipsSchema<C>(
  relationships: Readonly<Record<string, RelationshipDef<C>>>,
): ZodType | undefined {
  const entries = Object.entries(relationships);
  if (entries.length === 0) return undefined;
  return z.object(Object.fromEntries(entries.map(([name, def]) => [name, relationshipSchema(def).optional()])));
}

/**
 * Every resource reachable from `root` through its relationships, `root` first, each visited once.
 *
 * This is what calls the thunks, so it runs on first use rather than at declaration - two resources naming
 * each other are both defined by then, which is the whole reason the declaration holds a thunk.
 */
export function reachableResources<C>(root: RelatedResource<C>): RelatedResource<C>[] {
  const seen = new Map<string, RelatedResource<C>>();
  const visit = (resource: RelatedResource<C>): void => {
    if (seen.has(resource.type)) return;
    seen.set(resource.type, resource);
    for (const def of Object.values(resource.relationships)) visit(def.related());
  };
  visit(root);
  return [...seen.values()];
}
