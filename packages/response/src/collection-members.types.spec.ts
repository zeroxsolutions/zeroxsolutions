import { z, type ZodType } from 'zod';
import {
  countedCollectionMetaSchema,
  jsonApiResource,
  JSON_API_MEDIA_TYPE,
  listResponse,
  offsetPaginationLinksSchema,
  type CollectionExtras,
  type JsonApiResponse,
} from './index.js';

/** The document a response object declares. */
type DocumentOf<R> = R extends JsonApiResponse<ZodType<infer D>> ? D : never;

const places = jsonApiResource('places', z.object({ name: z.string() }));
const declared = listResponse('Places', places, {
  meta: countedCollectionMetaSchema,
  links: offsetPaginationLinksSchema,
});
const loose = listResponse('Places', places);
type Declared = DocumentOf<typeof declared>;
type Loose = DocumentOf<typeof loose>;

const links = { self: '/v1/places', first: '/v1/places', prev: null, next: null, last: '/v1/places' };

// Never called: each body only has to typecheck, which the package's typecheck target runs.
export function declaredMembersAreRequiredAndTyped(document: Declared, other: Loose): void {
  const total: number = document.meta.total;
  const prev: string | null = document.links.prev;
  // @ts-expect-error - an undeclared collection's meta may be absent
  const untyped: number = other.meta.total;
  void [total, prev, untyped];
}

export async function aHandlerDocumentChecksAgainstTheDeclaration(): Promise<void> {
  const answered: Declared = await places.serializeMany([], { links, meta: { total: 1 } });
  // @ts-expect-error - a document with no total is not the one the route declared
  const missingTotal: Declared = await places.serializeMany([], { links, meta: {} });
  void [answered, missingTotal];
}

export async function aConditionalMemberMatchesAnOptionalDeclaration(facets?: { beach: number }): Promise<void> {
  const withFacets = listResponse('Places', places, {
    meta: countedCollectionMetaSchema.extend({ facets: z.record(z.string(), z.number()).optional() }),
    links: offsetPaginationLinksSchema,
  });
  const answered: DocumentOf<typeof withFacets> = await places.serializeMany([], {
    links,
    meta: { total: 1, ...(facets && { facets }) },
  });
  void answered;
}

export async function aMemberOnOneBranchOnlyIsNotTheDeclaration(withTotal: boolean): Promise<void> {
  // @ts-expect-error - one branch sends no meta, so the document may lack the total the route declared
  const answered: Declared = await places.serializeMany([], withTotal ? { links, meta: { total: 1 } } : { links });
  void answered;
}

export async function aMistypedExtraIsRefused(): Promise<void> {
  // @ts-expect-error - `mets` is no member of a collection document, and would be dropped unsent
  await places.serializeMany([], { links, mets: { total: 1 } });
}

export async function undeclaredCallsKeepTheLooseDocument(extras: CollectionExtras): Promise<void> {
  const bare: Loose = await places.serializeMany([]);
  const typed: Loose = await places.serializeMany([], extras);
  void [bare, typed];
}

const versionedPlaces = jsonApiResource('places', z.object({ name: z.string() }), {
  meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row['version'] as number }) },
});
const versionedList = listResponse('Places', versionedPlaces, {
  meta: countedCollectionMetaSchema,
  links: offsetPaginationLinksSchema,
});

export async function eachItemMetaIsAdvertisedAsDeclared(loose: Loose): Promise<void> {
  const answered: DocumentOf<typeof versionedList> = await versionedPlaces.serializeMany([], {
    links,
    meta: { total: 1 },
  });
  const version: number = answered.data[0].meta.version;
  // @ts-expect-error - an item of a resource that declares no meta may carry none
  const untyped: number = loose.data[0].meta.version;
  // @ts-expect-error - a document whose items carry no meta is not the one a versioned route declared
  const unversioned: DocumentOf<typeof versionedList> = await places.serializeMany([], { links, meta: { total: 1 } });
  void [version, untyped, unversioned];
}

// @ts-expect-error - nextPage is no pagination link the standard defines
listResponse('Places', places, { links: z.object({ nextPage: z.string() }) });

describe('collection members', () => {
  it('declares the response without throwing', () => {
    expect(declared.content[JSON_API_MEDIA_TYPE].schema).toBeDefined();
  });
});
