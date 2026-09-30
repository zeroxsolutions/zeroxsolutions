import { z } from 'zod';
import type { input, output, ZodObject, ZodType } from 'zod';
import {
  jsonApiObjectSchema,
  metaSchema,
  type JsonApiObject,
  type Meta,
  type ResourceIdentifier,
} from './primitives.js';
import { RequestConflict, RequestForbidden } from './request-refusal.js';

/** Whether a request document creates its resource, or updates the one its URL names. */
export type RequestMode = 'create' | 'update';

/** What a request document needs of a relationship: how many it holds, and the type it points at. */
interface WritableRelationship {
  readonly cardinality: 'one' | 'many';
  readonly related: () => { readonly type: string };
}

/** What a request document needs of a resource declaration - every `jsonApiResource` is one. */
export interface WritableResource {
  readonly type: string;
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

/** The identifier a relationship's linkage carries, typed by the resource it points at. */
type IdentifierOf<D> = D extends { related: () => { type: infer T extends string } } ? { type: T; id: string } : never;

/** A relationship as a request writes it: a to-one's identifier or `null`, a to-many's identifiers. */
type LinkageOf<D> = D extends { cardinality: 'many' }
  ? { data: readonly IdentifierOf<D>[] }
  : D extends { cardinality: 'one' }
    ? { data: IdentifierOf<D> | null }
    : { data: IdentifierOf<D> | readonly IdentifierOf<D>[] | null };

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
 * The request document a route declares for `R`: one resource object under `data`, the attributes it names under
 * `attributes`, and each relationship it names as a relationship object. `S` picks what a client sends (`'input'`) or
 * what the handler reads (`'output'`).
 */
export type RequestDocument<
  R extends WritableResource,
  M extends RequestMode,
  AK extends AttributeName<R> = never,
  RK extends RelationshipName<R> = never,
  S extends Side = 'output',
> = {
  data: { type: R['type'] } & (M extends 'update' ? { id: string } : { id?: never }) &
    Member<'attributes', AK, AttributesOf<R, AK, M, S>, M> &
    Member<'relationships', RK, LinkagesOf<R, RK, M>, M>;
  meta?: Meta;
  jsonapi?: JsonApiObject;
};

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
 * The body schema of a write, built from the same resource declaration the route answers with, so the document a
 * client reads and the one it writes cannot drift.
 *
 * `'create'` requires `data.type`, refuses `data.id`, keeps each named attribute as optional as its schema makes it,
 * and requires each named relationship (a to-one left empty is sent as `{ data: null }`). `'update'` requires
 * `data.type` and `data.id`, and makes every member optional, because JSON:API 1.1 has a server read a missing member
 * as its current value.
 *
 * Call it once every related resource it names has been declared, since it reads each one's `type`.
 *
 * @param writes - the attributes and relationships a client may write; a name the resource does not declare fails to
 *   compile
 * @throws Error at declaration on a name the resource does not declare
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

  // A member is left out only where the route names nothing under it, or on an update.
  const present = (schema: ZodType, names: readonly string[]): ZodType =>
    mode === 'update' || names.length === 0 ? schema.optional() : schema;
  const mask: Record<string, true> = Object.fromEntries(attributes.map((name) => [name, true] as const));
  const picked = resource.attributes.pick(mask);
  const attributesSchema = (mode === 'update' ? picked.partial() : picked).strict();
  const relationshipsSchema = z
    .object(
      Object.fromEntries(
        relationships.map((name) => {
          const def = resource.relationships[name] as WritableRelationship;
          const identifier = z.object({ type: z.literal(def.related().type), id: z.string() }).strict();
          const linkage = z
            .object({ data: def.cardinality === 'one' ? identifier.nullable() : z.array(identifier) })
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
          ...(mode === 'update' ? { id: z.string() } : {}),
          attributes: present(attributesSchema, attributes),
          relationships: present(relationshipsSchema, relationships),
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
type IdsOf<L> = L extends readonly { id: string }[] ? string[] : L extends { id: string } ? string : null;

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
