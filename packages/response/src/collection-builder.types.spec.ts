import { z, type ZodType } from 'zod';
import {
  countedCollectionMetaSchema,
  jsonApiResource,
  listResponse,
  offsetPaginationLinksSchema,
  pagedCollectionMetaSchema,
  type JsonApiResponse,
} from './index.js';

/** The document a response object declares. */
type DocumentOf<R> = R extends JsonApiResponse<ZodType<infer D>> ? D : never;

const placeId = z.codec(z.string().startsWith('plc_'), z.uuid(), {
  decode: (wire) => wire.slice(4),
  encode: (uuid) => `plc_${uuid}`,
});
const placeRow = z.object({ id: placeId, name: z.string() });
const places = jsonApiResource('places', placeRow.omit({ id: true }), { id: placeRow.shape.id.in, row: placeRow });
const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));

const facetsSchema = z.object({ kind: z.number() });
const getList = listResponse('Places', places, {
  meta: countedCollectionMetaSchema,
  links: offsetPaginationLinksSchema,
});
const queryList = listResponse('Places', places, { meta: pagedCollectionMetaSchema.extend({ facets: facetsSchema }) });

const domain = { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Hoi An' };
const query = { offset: 0, limit: 20 };

// Never called: each body only has to typecheck, which the package's typecheck target runs.
export async function aGetChainIsTheDocumentAGetRouteDeclares(): Promise<void> {
  const document: DocumentOf<typeof getList> = await places
    .collection([domain], query)
    .paged(1)
    .linked('/v1/places', {})
    .serialize();
  const next: string | null = document.links.next;
  const total: number = document.meta.total;
  void [next, total];
}

export async function aBodyQueryChainCarriesEveryMetaMemberAndNoLinks(): Promise<void> {
  const built = await places
    .collection([domain], query)
    .paged(1)
    .meta({ facets: { kind: 3 } })
    .serialize();
  const document: DocumentOf<typeof queryList> = built;
  const kind: number = built.meta.facets.kind;
  const offset: number = built.meta.page.offset;
  // @ts-expect-error - a page with no links is not the document a route declaring links answers
  const linked: DocumentOf<typeof getList> = built;
  void [document, kind, offset, linked];
}

export function rowsAreDomainRowsWhereTheResourceDeclaresACodec(): void {
  places.collection([domain]);
  // @ts-expect-error - a resource declaring a row codec takes domain rows, whose id is a uuid, not a wire row's text
  places.collection([{ id: 42, name: 'Hoi An' }]);
  orgs.collection([{ id: 'org_1', name: 'Acme' }]);
  // @ts-expect-error - a resource declaring no codec takes wire rows, which carry a string id
  orgs.collection([{ name: 'Acme' }]);
}

describe('the collection builder types', () => {
  it('declares both responses without throwing', () => {
    expect([getList, queryList]).toHaveLength(2);
  });
});
