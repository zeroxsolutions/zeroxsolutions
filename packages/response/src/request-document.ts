import { z } from 'zod';
import type { input, output, ZodObject, ZodType } from 'zod';
import {
  jsonApiObjectSchema,
  metaSchema,
  relationshipLinksSchema,
  resourceLinksSchema,
  type JsonApiObject,
  type Meta,
  type RelationshipLinks,
  type ResourceIdentifier,
  type ResourceLinks,
} from './primitives.js';
import type { IdOf } from './document-graph.js';
import { RequestConflict, RequestForbidden } from './request-refusal.js';

/** Whether a request document creates its resource, or updates the one its URL names. */
export type RequestMode = 'create' | 'update';

/** What a request document needs of a relationship: how many it holds, and the type and id it points at. */
interface WritableRelationship {
  readonly cardinality: 'one' | 'many';
  readonly related: () => { readonly type: string; readonly id?: ZodType<string, string> };
}

/** What a request document needs of a resource declaration - every `jsonApiResource` is one. */
export interface WritableResource {
  readonly type: string;
  /** The id an update names, as the wire carries it; omitted, any text. */
  readonly id?: ZodType<string, string>;
  readonly attributes: ZodObject;
  readonly relationships: Readonly<Record<string, WritableRelationship>>;
}

/** The attribute names a resource declares. */
export type AttributeName<R extends WritableResource> = keyof R['attributes']['shape'] & string;

/** The relationship names a resource declares, and none where it declares no relationship. */
export type RelationshipName<R extends WritableResource> = string extends keyof R['relationships']
  ? never
  : keyof R['relationships'] & string;

/** Which side of the schema a document type describes: what a client sends, or what a handler reads. */
type Side = 'input' | 'output';

/** `T`'s members named in `K`, each keeping the optionality `T` gives it. */
type PickMembers<T, K> = { [P in keyof T as P extends K ? P : never]: T[P] };

type AttributesOf<R extends WritableResource, K, M extends RequestMode, S extends Side> = M extends 'update'
  ? Partial<PickMembers<S extends 'input' ? input<R['attributes']> : output<R['attributes']>, K>>
  : PickMembers<S extends 'input' ? input<R['attributes']> : output<R['attributes']>, K>;

/**
 * The identifier a relationship's linkage carries, typed by the resource it points at. Its `lid` and `meta` are
 * members JSON:API 1.1 allows, which the schema accepts and nothing reads.
 */
type IdentifierOf<D> = D extends { related: () => infer X extends { type: string } }
  ? { type: X['type']; id: IdOf<X>; lid?: string; meta?: Meta }
  : never;

/** The members JSON:API 1.1 lets a relationship object carry beside its `data`, accepted and never read. */
export interface LinkageExtras {
  meta?: Meta;
  links?: RelationshipLinks;
}

/** A relationship as a request writes it: a to-one's identifier or `null`, a to-many's identifiers. */
type LinkageOf<D> = (D extends { cardinality: 'many' }
  ? { data: readonly IdentifierOf<D>[] }
  : D extends { cardinality: 'one' }
    ? { data: IdentifierOf<D> | null }
    : { data: IdentifierOf<D> | readonly IdentifierOf<D>[] | null }) &
  LinkageExtras;

type LinkagesOf<R extends WritableResource, K extends RelationshipName<R>, M extends RequestMode> = M extends 'update'
  ? { [P in K]?: LinkageOf<R['relationships'][P]> }
  : { [P in K]: LinkageOf<R['relationships'][P]> };

/** A member a route names nothing under, or any member of an update, may be left out; a create sends what it names. */
type Member<N extends string, K, V, M extends RequestMode> = [K] extends [never]
  ? { [P in N]?: V }
  : M extends 'update'
    ? { [P in N]?: V }
    : { [P in N]: V };

/**
 * A create's `attributes`, which it sends only where one attribute it names is required: JSON:API makes the member
 * optional, so a create whose named attributes are all optional may leave it out.
 */
type AttributesMember<R extends WritableResource, AK, M extends RequestMode, S extends Side> =
  Record<never, never> extends PickMembers<input<R['attributes']>, AK>
    ? { attributes?: AttributesOf<R, AK, M, S> }
    : Member<'attributes', AK, AttributesOf<R, AK, M, S>, M>;

/** The members JSON:API 1.1 lets a resource object carry beside its type, id and fields, accepted and never read. */
export interface ResourceObjectExtras {
  lid?: string;
  meta?: Meta;
  links?: ResourceLinks;
}

/**
 * The request document a route declares for `R`: one resource object under `data`, the attributes it names under
 * `attributes`, and each relationship it names as a relationship object. `S` picks what a client sends (`'input'`) or
 * what the handler reads (`'output'`). A conditional, so a route's emitted declaration spells the document and never
 * the resource `R` it was built from.
 */
export type RequestDocument<
  R extends WritableResource,
  M extends RequestMode,
  AK extends AttributeName<R> = never,
  RK extends RelationshipName<R> = never,
  S extends Side = 'output',
> = R extends unknown
  ? {
      data: { type: R['type'] } & ResourceObjectExtras &
        (M extends 'update' ? { id: IdOf<R> } : { id?: never }) &
        AttributesMember<R, AK, M, S> &
        Member<'relationships', RK, LinkagesOf<R, RK, M>, M>;
      meta?: Meta;
      jsonapi?: JsonApiObject;
    }
  : never;

/** The schema {@link requestDocumentSchema} builds: it reads what a client sends into what a handler reads. */
export type RequestDocumentSchema<
  R extends WritableResource,
  M extends RequestMode,
  AK extends AttributeName<R>,
  RK extends RelationshipName<R>,
> = ZodType<RequestDocument<R, M, AK, RK, 'output'>, RequestDocument<R, M, AK, RK, 'input'>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One JSON Pointer segment: RFC 6901 escapes `~` as `~0` and `/` as `~1`, in that order. */
const pointerSegment = (name: string): string => name.replaceAll('~', '~0').replaceAll('/', '~1');

/**
 * Throws what JSON:API 1.1 answers 409 or 403, in the order the standard's checks come: the type, a client id, then
 * each member the route does not write. It reads the body as sent, so it checks only what it can read and leaves
 * every other defect to the schema's own issue, which the validation hook answers 422.
 */
function refuseUnsupported(
  body: unknown,
  type: string,
  mode: RequestMode,
  writes: { readonly attributes: readonly string[]; readonly relationships: readonly string[] },
): void {
  if (!isRecord(body) || !isRecord(body['data'])) return;
  const data = body['data'];
  const sentType = data['type'];
  if (typeof sentType === 'string' && sentType !== type) {
    throw new RequestConflict('/data/type', `This endpoint writes "${type}", and the document names "${sentType}".`);
  }
  if (mode === 'create' && Object.hasOwn(data, 'id')) {
    throw new RequestForbidden('/data/id', `A "${type}" is given its id by the server, so a create names none.`);
  }
  for (const member of ['attributes', 'relationships'] as const) {
    const sent = data[member];
    if (!isRecord(sent)) continue;
    const refused = Object.keys(sent).find((name) => !writes[member].includes(name));
    if (refused !== undefined) {
      throw new RequestForbidden(
        `/data/${member}/${pointerSegment(refused)}`,
        `This endpoint does not write "${refused}" on "${type}".`,
      );
    }
  }
}

/**
 * Whether `schema` fills a value for a key left out, asked of the schema itself so any `.default()`, `.prefault()` or
 * `.catch()`, beneath whatever wraps it, answers. An async schema cannot be asked in a sync parse and reads as `false`.
 */
function fillsWhenMissing(schema: ZodType): boolean {
  try {
    const result = schema.safeParse(undefined);
    return result.success && result.data !== undefined;
  } catch (error) {
    if (error instanceof z.core.$ZodAsyncError) return false;
    throw error;
  }
}

/**
 * The body schema of a write, built from the same resource declaration the route answers with, so the document a
 * client reads and the one it writes cannot drift.
 *
 * `'create'` requires `data.type`, refuses `data.id`, keeps each named attribute as optional as its schema makes it,
 * and requires each named relationship (a to-one left empty is sent as `{ data: null }`). It requires `attributes`
 * itself only where one named attribute is required, since JSON:API makes the member optional. `'update'` requires
 * `data.type` and `data.id`, and makes every member optional, because JSON:API 1.1 has a server read a missing member
 * as its current value. An update therefore refuses, at declaration, to name an attribute whose schema fills a value
 * for a missing key, through a `.default()`, a `.prefault()` or a `.catch()` beneath any wrapper, since the fill would
 * overwrite the stored value. An attribute whose schema is async is not asked, since a sync parse cannot run it, and
 * is accepted as it is.
 *
 * Every other member JSON:API 1.1 defines for a request is accepted and read by nothing: `lid`, `meta` and `links` on
 * the resource object, `meta` and `links` on a relationship object, `lid` and `meta` on an identifier, and the
 * top-level `meta` and `jsonapi`. A member it does not define fails the schema.
 *
 * Call it once every related resource it names has been declared, since it reads each one's `type`.
 *
 * @param writes - the attributes and relationships a client may write; a name the resource does not declare fails to
 *   compile
 * @throws Error at declaration on a name the resource does not declare, or on an update naming an attribute that
 *   fills a value for a missing key
 * @throws RequestConflict on a `data.type` other than the resource's - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6)
 * @throws RequestForbidden on a `data.id` in a create, or on an attribute or relationship `writes` does not name - out
 *   of `safeParse` as well
 */
export function requestDocumentSchema<
  R extends WritableResource,
  M extends RequestMode,
  const AK extends AttributeName<R> = never,
  const RK extends RelationshipName<R> = never,
>(
  resource: R,
  mode: M,
  writes: { readonly attributes?: readonly AK[]; readonly relationships?: readonly RK[] } = {},
): RequestDocumentSchema<R, M, AK, RK> {
  const attributes: readonly string[] = writes.attributes ?? [];
  const relationships: readonly string[] = writes.relationships ?? [];
  for (const name of attributes) {
    if (!Object.hasOwn(resource.attributes.shape, name)) {
      throw new Error(`"${resource.type}" declares no attribute "${name}".`);
    }
  }
  for (const name of relationships) {
    if (!Object.hasOwn(resource.relationships, name)) {
      throw new Error(`"${resource.type}" declares no relationship "${name}".`);
    }
  }
  if (mode === 'update') {
    const filling = attributes.find((name) => fillsWhenMissing(resource.attributes.shape[name] as ZodType));
    if (filling !== undefined) {
      throw new Error(
        `The update names "${filling}", whose schema fills a value when the key is missing; a PATCH would overwrite ` +
          `the stored value. Drop the default from the resource's attribute, or leave "${filling}" out of the update.`,
      );
    }
  }

  // A member is left out only where the route names nothing under it that a create must send, or on an update.
  const present = (schema: ZodType, required: boolean): ZodType =>
    mode === 'update' || !required ? schema.optional() : schema;
  const mask: Record<string, true> = Object.fromEntries(attributes.map((name) => [name, true] as const));
  const picked = resource.attributes.pick(mask);
  const attributesSchema = (mode === 'update' ? picked.partial() : picked).strict();
  // What zod documents as the test of an optional schema, which is also what an object runs on a missing key.
  const someAttributeRequired =
    mode === 'create' && Object.values<ZodType>(picked.shape).some((schema) => !schema.safeParse(undefined).success);
  const relationshipsSchema = z
    .object(
      Object.fromEntries(
        relationships.map((name) => {
          const def = resource.relationships[name] as WritableRelationship;
          const related = def.related();
          const identifier = z
            .object({
              type: z.literal(related.type),
              id: related.id ?? z.string(),
              lid: z.string().optional(),
              meta: metaSchema.optional(),
            })
            .strict();
          const linkage = z
            .object({
              data: def.cardinality === 'one' ? identifier.nullable() : z.array(identifier),
              meta: metaSchema.optional(),
              links: relationshipLinksSchema.optional(),
            })
            .strict();
          return [name, mode === 'update' ? linkage.optional() : linkage];
        }),
      ),
    )
    .strict();
  const document = z
    .object({
      data: z
        .object({
          type: z.literal(resource.type),
          ...(mode === 'update' ? { id: resource.id ?? z.string() } : {}),
          lid: z.string().optional(),
          attributes: present(attributesSchema, someAttributeRequired),
          relationships: present(relationshipsSchema, relationships.length > 0),
          meta: metaSchema.optional(),
          links: resourceLinksSchema.optional(),
        })
        .strict(),
      meta: metaSchema.optional(),
      jsonapi: jsonApiObjectSchema.optional(),
    })
    .strict();
  const checked = z.preprocess((body) => {
    refuseUnsupported(body, resource.type, mode, { attributes, relationships });
    return body;
  }, document);
  // zod types a preprocessed input as `unknown`; what a client sends is the document itself, which a typed client reads.
  return checked as unknown as RequestDocumentSchema<R, M, AK, RK>;
}

/** What {@link readRequestDocument} reads: any document {@link requestDocumentSchema} produced. */
interface RequestDocumentLike {
  data: {
    id?: string;
    attributes?: object;
    relationships?: Readonly<
      Record<string, { data: ResourceIdentifier | readonly ResourceIdentifier[] | null } | undefined>
    >;
  };
}

/** The ids a relationship's linkage names: one or `null` for a to-one, a list for a to-many. */
type IdsOf<L> = L extends readonly { id: infer I }[] ? I[] : L extends { id: infer I } ? I : null;

/** What a handler writes from a request document: its attributes, and each relationship as the ids it names. */
export type ReadRequestDocument<D> = D extends { data: infer Data }
  ? {
      attributes: Data extends { attributes?: infer A } ? Exclude<A, undefined> : Record<never, never>;
      relationships: Data extends { relationships?: infer L }
        ? {
            [K in keyof Exclude<L, undefined>]: IdsOf<
              Exclude<Exclude<L, undefined>[K], undefined> extends { data: infer X } ? X : never
            >;
          }
        : Record<never, never>;
    }
  : never;

const idsOf = (data: ResourceIdentifier | readonly ResourceIdentifier[] | null): string | string[] | null =>
  data === null
    ? null
    : Array.isArray(data)
      ? data.map((one: ResourceIdentifier) => one.id)
      : (data as ResourceIdentifier).id;

/**
 * Hands a handler what a request document writes: the attributes as sent, and each relationship reduced to the id it
 * names, `null` for a cleared to-one, or a list. A member the document left out stays out, which on an update means
 * keep its current value.
 *
 * @param options - on an update, the id the URL names, spelled as the path carries it; a create takes none
 * @throws RequestConflict when an update's `data.id` is not the URL's, which JSON:API 1.1 answers 409
 */
export function readRequestDocument<D extends RequestDocumentLike>(
  document: D,
  ...options: D extends { data: { id: string } } ? [options: { id: string }] : []
): ReadRequestDocument<D> {
  const { data } = document;
  const [url] = options as unknown as [{ id: string }?];
  if (url !== undefined && data.id !== url.id) {
    throw new RequestConflict('/data/id', `The document names "${String(data.id)}", and the URL names "${url.id}".`);
  }
  const relationships = Object.fromEntries(
    Object.entries(data.relationships ?? {}).flatMap(([name, linkage]) =>
      linkage === undefined ? [] : [[name, idsOf(linkage.data)] as const],
    ),
  );
  // The shape is the document's own, which the route's schema declared; the reduction above is what differs.
  return { attributes: data.attributes ?? {}, relationships } as ReadRequestDocument<D>;
}
