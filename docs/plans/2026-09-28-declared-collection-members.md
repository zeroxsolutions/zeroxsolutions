# Declared collection members Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `listResponse` accepts `{ meta, links }`, so a collection route publishes and types the members it always sends, and `response` 0.15.0 ships with it.

**Architecture:** A declared member becomes a required member of the collection document schema. A member that is not declared keeps the loose, optional schema it has today. `CollectionDocument` gets two type parameters that default to "not declared". `serializeMany` types its result from the extras it is handed, so Hono can check a handler's document against what the route declared. Two schemas every consumer needs ship beside `paginationLinksSchema`.

**Tech Stack:** TypeScript, zod 4, vitest, nx release.

**Spec:** `docs/specs/2026-09-28-declared-collection-members-design.md`

## Global Constraints

- Additive only. Every existing `listResponse(description, resource)` and `serializeMany(rows, extras?, ...)` call compiles, and publishes the same thing it did before.
- Every commit touches `packages/response` only. Its type is `feat(response)` or `docs(response)`, never `!`. If a commit touched another package's files, nx would attribute the bump to that package too.
- Every run of text is plain ASCII.
- Every commit ends with exactly these two trailer lines:
  ```
  Refs: zeroxsolutions/travel#284
  Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
  ```
  Use that exact Co-Authored-By line, whatever your own model is.
- All work is in the worktree `/Users/tus/ZeroXSolutions/zeroxsolutions/.claude/worktrees/declared-collection-members`, on branch `feat/declared-collection-members`. Never commit in `/Users/tus/ZeroXSolutions/zeroxsolutions` itself.
- Run a target through nx (`pnpm nx run @zeroxsolutions/response:<target>`), never through the tool directly.

## Review Focus

1. A handler that builds `meta` conditionally (`{ total, ...(facets && { facets }) }`) against a declared schema whose `facets` is optional must typecheck. travel's places route does exactly this. Pinned in Task 3.
2. An undeclared `listResponse` must hand back the resource's own cached `collectionDocument`, the same object, so each existing route's `/api/doc` output stays byte for byte what it was. Pinned in Task 2.
3. `serializeMany` called with no extras, or with a variable typed `CollectionExtras`, must still return the loose document type. Otherwise every travel route that has not declared yet stops compiling. Pinned in Task 3.
4. A declared document schema must render through `z.toJSONSchema` without throwing: no `z.never()`, no lazy member. A schema that does not render answers 500 on a consumer's `/api/doc`. Pinned in Task 2.
5. `offsetPaginationLinksSchema` must accept what `@zeroxsolutions/query`'s `collectionLinks` returns: five members, with `prev` and `next` null on a single page. Pinned in Task 1 with that literal shape.

---

### Task 0: Workspace

- [ ] **Step 1: Install**

Run: `pnpm install --frozen-lockfile` (in the worktree root)
Expected: exit 0.

- [ ] **Step 2: Baseline**

Run: `pnpm nx run-many -t typecheck test --projects=@zeroxsolutions/response`
Expected: `Successfully ran targets typecheck, test for 1 project`. If it fails, stop and report. Do not fix it.

### Task 1: The two shared schemas

**Files:**

- Modify: `packages/response/src/primitives.ts` (after `paginationLinksSchema`)
- Modify: `packages/response/src/index.ts` (the `./primitives.js` export)
- Test: `packages/response/src/primitives.spec.ts`

**Interfaces:**

- Produces: `countedCollectionMetaSchema: ZodObject<{ total: ZodNumber }>` and `offsetPaginationLinksSchema: ZodObject<{ self, first, last: ZodString; prev, next: ZodNullable<ZodString> }>`, both exported from the root.

- [ ] **Step 1: Write the failing tests**

Append to `packages/response/src/primitives.spec.ts`, and add `countedCollectionMetaSchema` and `offsetPaginationLinksSchema` to its existing import from `./primitives.js`:

```ts
describe('countedCollectionMetaSchema', () => {
  it('accepts a count of zero', () => {
    expect(countedCollectionMetaSchema.safeParse({ total: 0 }).success).toBe(true);
  });

  it.each([-1, 1.5, '3'])('refuses %s as a total', (total) => {
    expect(countedCollectionMetaSchema.safeParse({ total }).success).toBe(false);
  });
});

describe('offsetPaginationLinksSchema', () => {
  // The literal shape `collectionLinks` (@zeroxsolutions/query) returns for a single page.
  const singlePage = { self: '/v1/places', first: '/v1/places', prev: null, next: null, last: '/v1/places' };

  it('accepts a single page, whose prev and next are null', () => {
    expect(offsetPaginationLinksSchema.safeParse(singlePage).success).toBe(true);
  });

  it('refuses a link object where a string is declared', () => {
    expect(
      offsetPaginationLinksSchema.safeParse({ ...singlePage, next: { href: '/v1/places?page[offset]=20' } }).success,
    ).toBe(false);
  });

  it('refuses a page with no last link, which offset paging always knows', () => {
    const { last: _last, ...withoutLast } = singlePage;
    expect(offsetPaginationLinksSchema.safeParse(withoutLast).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `pnpm nx run @zeroxsolutions/response:test -- --run src/primitives.spec.ts`
Expected: FAIL, because `countedCollectionMetaSchema` is not exported.

- [ ] **Step 3: Implement**

In `packages/response/src/primitives.ts`, directly after the `PaginationLinks` type:

```ts
/**
 * The `meta` of a collection that counts its rows: `total` is how many match the read, across every page.
 *
 * This is house vocabulary, not the cursor-pagination profile's `meta.page.total`. That profile
 * describes cursor paging, and this house pages by `page[offset]` and `page[limit]`.
 */
export const countedCollectionMetaSchema = z.object({ total: z.number().int().nonnegative() });

/**
 * The links an offset-paged collection always carries. `first` and `last` always exist under offset
 * paging, so they are strings; `prev` and `next` are null where there is no such page.
 */
export const offsetPaginationLinksSchema = z.object({
  self: z.string(),
  first: z.string(),
  last: z.string(),
  prev: z.string().nullable(),
  next: z.string().nullable(),
});
```

In `packages/response/src/index.ts`, beside the existing `export type { ... } from './primitives.js';`, add a value export:

```ts
export { countedCollectionMetaSchema, offsetPaginationLinksSchema } from './primitives.js';
```

- [ ] **Step 4: Run to see it pass**

Run: `pnpm nx run @zeroxsolutions/response:test -- --run src/primitives.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/response/src/primitives.ts packages/response/src/primitives.spec.ts packages/response/src/index.ts
git commit -m "feat(response): ship the counted meta and offset links a collection sends" -m "Why: every consumer's collection sends meta.total and five offset links, and without a shared schema each would declare its own copy." -m "Refs: zeroxsolutions/travel#284
Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

### Task 2: `listResponse` declares members

**Files:**

- Modify: `packages/response/src/document.ts:47-54` (`CollectionDocument`), `:119-129` (`collectionDocumentSchema`)
- Modify: `packages/response/src/api-response.ts:78-84` (`listResponse`)
- Test: `packages/response/src/api-response.spec.ts`

**Interfaces:**

- Consumes: `countedCollectionMetaSchema` and `offsetPaginationLinksSchema` (Task 1).
- Produces:
  - `type CollectionDocument<A, M = never, L = never>`. `never` means not declared: that member is optional and loose. Anything else means the member is required and has that type.
  - `collectionDocumentSchema<A, C, M, L>(root, members?: { meta?: ZodType; links?: ZodType })`.
  - `listResponse<A, C, M extends ZodType<Meta> = never, L extends ZodType<PaginationLinks> = never>(description, resource, members?: { meta?: M; links?: L }): JsonApiResponse<ZodType<CollectionDocument<output<A>, output<M>, output<L>>>>`.

- [ ] **Step 1: Write the failing tests**

Append to `packages/response/src/api-response.spec.ts`. Extend its import to `import { countedCollectionMetaSchema, errorResponse, jsonApiResource, JSON_API_MEDIA_TYPE, listResponse, offsetPaginationLinksSchema, type RetryAfterHeader } from './index.js';` and add `import { z } from 'zod';`:

```ts
describe('listResponse', () => {
  const places = jsonApiResource('places', z.object({ name: z.string() }));
  const page = { data: [{ type: 'places', id: 'p1', attributes: { name: 'Hoi An' } }] };
  const links = { self: '/v1/places', first: '/v1/places', prev: null, next: null, last: '/v1/places' };

  describe('with no members declared', () => {
    it('answers the resource own collection document, so what it publishes is unchanged', () => {
      expect(listResponse('Places', places).content[JSON_API_MEDIA_TYPE].schema).toBe(places.collectionDocument);
    });
  });

  describe('with meta and links declared', () => {
    const schema = listResponse('Places', places, {
      meta: countedCollectionMetaSchema,
      links: offsetPaginationLinksSchema,
    }).content[JSON_API_MEDIA_TYPE].schema;

    it('accepts a page carrying its total and its links', () => {
      expect(schema.safeParse({ ...page, links, meta: { total: 3 } }).success).toBe(true);
    });

    it('refuses a page with no meta, which the route promised', () => {
      expect(schema.safeParse({ ...page, links }).success).toBe(false);
    });

    it('refuses a page with no links, which the route promised', () => {
      expect(schema.safeParse({ ...page, meta: { total: 3 } }).success).toBe(false);
    });

    it('publishes both members as required, total as a non-negative integer', () => {
      const published = z.toJSONSchema(schema) as {
        required?: string[];
        properties: { meta: { properties: Record<string, unknown> }; links: { required?: string[] } };
      };

      expect(published.required).toEqual(expect.arrayContaining(['data', 'meta', 'links']));
      expect(published.properties.meta.properties['total']).toMatchObject({ type: 'integer', minimum: 0 });
      expect(published.properties.links.required).toEqual(
        expect.arrayContaining(['self', 'first', 'last', 'prev', 'next']),
      );
    });
  });

  describe('with meta alone declared', () => {
    const schema = listResponse('Places', places, { meta: countedCollectionMetaSchema }).content[JSON_API_MEDIA_TYPE]
      .schema;

    it('keeps links optional', () => {
      expect(schema.safeParse({ ...page, meta: { total: 1 } }).success).toBe(true);
    });
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `pnpm nx run @zeroxsolutions/response:test -- --run src/api-response.spec.ts`
Expected: FAIL. `listResponse` ignores its third argument, so the page with no meta and the page with no links both parse, and the published `required` lacks `meta`.

- [ ] **Step 3: Implement the document type and schema**

In `packages/response/src/document.ts`, replace the `CollectionDocument` interface with:

```ts
/**
 * One top-level member of a collection document. A route that declared it sends it every time, so it is
 * required and typed; one that did not keeps the standard's optional, free-form member.
 */
type CollectionMember<K extends 'links' | 'meta', Declared, Loose> = [Declared] extends [never]
  ? { [P in K]?: Loose }
  : { [P in K]: Declared };

/**
 * A collection document - the same members with `data` an array and paginated `links`.
 *
 * `M` and `L` are the `meta` and `links` a route declared, `never` where it declared none.
 */
export type CollectionDocument<A, M = never, L = never> = {
  data: ResourceObject<A>[];
  included?: ResourceObject<unknown>[];
  jsonapi?: JsonApiObject;
} & CollectionMember<'links', L, PaginationLinks> &
  CollectionMember<'meta', M, Meta>;
```

Replace `collectionDocumentSchema` with:

```ts
/**
 * The document for a COLLECTION - the same members, with `data` an array and paginated `links`.
 *
 * A member in `members` replaces the standard's optional one, so the route that declared it publishes it
 * as required. Strict at the top level for the same reason as {@link resourceDocumentSchema}.
 */
export function collectionDocumentSchema<A = unknown, C = unknown, M = never, L = never>(
  root: RelatedResource<C>,
  members: { meta?: ZodType; links?: ZodType } = {},
): ZodType<CollectionDocument<A, M, L>> {
  return z.strictObject({
    data: z.array(root.resourceObject),
    included: includedSchema(root).optional(),
    links: members.links ?? paginationLinksSchema.optional(),
    meta: members.meta ?? metaSchema.optional(),
    jsonapi: jsonApiObjectSchema.optional(),
  }) as unknown as ZodType<CollectionDocument<A, M, L>>;
}
```

- [ ] **Step 4: Implement `listResponse`**

In `packages/response/src/api-response.ts`, add `collectionDocumentSchema` to the `./document.js` import, `type Meta, type PaginationLinks` from `./primitives.js`, and replace `listResponse` with:

```ts
/**
 * The response object for a collection, off the resource's own declaration.
 *
 * @param members - the `meta` and `links` this route sends on every answer. Each one declared is published
 *   as required and typed, so a client reads it without narrowing; one left out stays the standard's
 *   optional, free-form member.
 */
export function listResponse<
  A extends ZodObject,
  C = unknown,
  M extends ZodType<Meta> = never,
  L extends ZodType<PaginationLinks> = never,
>(
  description: string,
  resource: JsonApiResource<A, C>,
  members: { meta?: M; links?: L } = {},
): JsonApiResponse<ZodType<CollectionDocument<output<A>, output<M>, output<L>>>> {
  const declared = members.meta !== undefined || members.links !== undefined;
  return answers(
    description,
    declared
      ? collectionDocumentSchema<output<A>, C, output<M>, output<L>>(resource, members)
      : (resource.collectionDocument as ZodType<CollectionDocument<output<A>, output<M>, output<L>>>),
  );
}
```

The cast in the undeclared arm is sound: with `M` and `L` both `never`, the target is the resource's own `CollectionDocument<output<A>>`.

- [ ] **Step 5: Run to see it pass**

Run: `pnpm nx run @zeroxsolutions/response:test -- --run src/api-response.spec.ts`
Expected: PASS.

Run: `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: PASS. If `resource.ts` fails because `CollectionDocument` is now a type alias, the fix belongs to Task 3's signature, so report it rather than casting it away.

- [ ] **Step 6: Commit**

```bash
git add packages/response/src/document.ts packages/response/src/api-response.ts packages/response/src/api-response.spec.ts
git commit -m "feat(response): let a collection response declare its meta and links" -m "Why: a route that always sends meta.total and five links published both as optional and loose, so neither its OpenAPI document nor a hono client could type them." -m "Refs: zeroxsolutions/travel#284
Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

### Task 3: `serializeMany` types what it was handed

**Files:**

- Modify: `packages/response/src/resource.ts:73-79` (the interface) and `:235-249` (the implementation)
- Modify: `packages/response/src/document.ts` (add `CollectionDocumentFor`)
- Modify: `packages/response/src/index.ts` (export `CollectionDocumentFor` beside `CollectionDocument`)
- Create: `packages/response/src/collection-members.types.spec.ts`

**Interfaces:**

- Consumes: `CollectionDocument<A, M, L>` and `listResponse(..., members)` (Task 2).
- Produces: `type CollectionDocumentFor<A, X> = CollectionDocument<A, X extends { meta: infer M } ? M : never, X extends { links: infer L } ? L : never>`, and `serializeMany<X extends CollectionExtras = Record<never, never>>(rows, extras?: X, requested?, ...context): Promise<CollectionDocumentFor<output<A>, X>>`.

- [ ] **Step 1: Write the failing type-level spec**

Create `packages/response/src/collection-members.types.spec.ts`:

```ts
import { z, type ZodType } from 'zod';
import {
  countedCollectionMetaSchema,
  jsonApiResource,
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
export async function declaredMembersAreRequiredAndTyped(document: Declared, other: Loose): Promise<void> {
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

export async function undeclaredCallsKeepTheLooseDocument(extras: CollectionExtras): Promise<void> {
  const bare: Loose = await places.serializeMany([]);
  const typed: Loose = await places.serializeMany([], extras);
  void [bare, typed];
}

// @ts-expect-error - nextPage is no pagination link the standard defines
listResponse('Places', places, { links: z.object({ nextPage: z.string() }) });

describe('collection members', () => {
  it('declares the response without throwing', () => {
    expect(declared.content['application/vnd.api+json'].schema).toBeDefined();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: FAIL in `collection-members.types.spec.ts`. `serializeMany` still returns the loose document, so `answered: Declared` is not assignable ("Property 'meta' is optional in type ... but required"), and the `missingTotal` directive is reported as unused. The `nextPage` directive should already be used, because Task 2's `L extends ZodType<PaginationLinks>` refuses a schema that shares no key with `PaginationLinks`. If it is reported unused, stop and report it. Do not weaken the case.

- [ ] **Step 3: Implement**

In `packages/response/src/document.ts`, after `CollectionDocument`:

```ts
/**
 * The collection document `serializeMany` answers for `extras`: each member it was handed is present and
 * typed as handed, which is what a route's declared members are checked against.
 */
export type CollectionDocumentFor<A, X> = CollectionDocument<
  A,
  X extends { meta: infer M } ? M : never,
  X extends { links: infer L } ? L : never
>;
```

In `packages/response/src/resource.ts`, import `CollectionDocumentFor` from `./document.js` and change the interface member:

```ts
  /**
   * Serializes rows into a collection document, merging in pagination `links` and `meta`.
   *
   * Typed off `extras`: a member passed is a member present, so the result checks against what the route
   * declared with `listResponse`.
   */
  serializeMany<X extends CollectionExtras = Record<never, never>>(
    rows: Row[],
    extras?: X,
    requested?: RequestedDocumentShape,
    ...context: LoadContextArguments<C>
  ): Promise<CollectionDocumentFor<output<A>, X>>;
```

Change the implementation (`resource.ts`, the `async serializeMany` in `jsonApiResource`) to the same generic signature, and its return cast to `as unknown as Promise<CollectionDocumentFor<output<A>, X>>`. The body does not change.

In `packages/response/src/index.ts`: `export type { CollectionDocument, CollectionDocumentFor, Relationship, ResourceDocument, ResourceObject } from './document.js';`

- [ ] **Step 4: Run to see it pass**

Run: `pnpm nx run-many -t typecheck test --projects=@zeroxsolutions/response`
Expected: PASS, with every `@ts-expect-error` used.

- [ ] **Step 5: Check that the dependents still compile**

Run: `pnpm nx run-many -t typecheck --projects=@zeroxsolutions/server,@zeroxsolutions/jsonapi --skip-nx-cache`
Expected: PASS. `server` builds documents and must not have to change.

- [ ] **Step 6: Commit**

```bash
git add packages/response/src/document.ts packages/response/src/resource.ts packages/response/src/index.ts packages/response/src/collection-members.types.spec.ts
git commit -m "feat(response): type a serialized collection by the members it was handed" -m "Why: a declared meta or links is only a contract if the handler's document is checked against it; typed loose, a route could drop total and still compile." -m "Refs: zeroxsolutions/travel#284
Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

### Task 4: README and the whole gate

**Files:**

- Modify: `packages/response/README.md:8-20` (the opening example), `:261-275` (Exports)

- [ ] **Step 1: Edit the opening example**

Replace the `listResponse` line and the `serializeMany` line of the opening block with:

```ts
  200: listResponse('Subjects', subjects, {       // { data: [...], included?, links, meta }
    meta: countedCollectionMetaSchema,
    links: offsetPaginationLinksSchema,
  }),
```

```ts
return c.json(await subjects.serializeMany(rows, { links, meta: { total } }, c.req.valid('query')));
```

Add `countedCollectionMetaSchema` and `offsetPaginationLinksSchema` to that block's import. Directly after the block's closing fence, add this paragraph:

```md
A collection declares the `meta` and `links` it sends on every answer, and each one declared is published
as required and typed. `serializeMany` types its document off what it is handed, so a handler that drops
`total` does not compile. A collection that declares neither keeps the standard's optional, free-form
members. `meta.total` is this house's own member: the cursor-pagination profile's `meta.page.total`
describes cursor paging, and these collections page by offset.
```

- [ ] **Step 2: Edit Exports**

In the Exports list, extend the first bullet to: "`okResponse` / `listResponse` / `errorResponse`, the `JsonApiResponse` they return (exported so a consumer's declaration emit can name it), `errorDocumentSchema`, which `errorResponse` returns inside it, and `countedCollectionMetaSchema` / `offsetPaginationLinksSchema`, which a collection route passes to `listResponse`;". In the paragraph after the list, change "the link and identifier primitives" to "the other link and identifier primitives".

- [ ] **Step 3: Check ASCII**

Run: `LC_ALL=C grep -n '[^ -~]' packages/response/README.md docs/specs/2026-09-28-declared-collection-members-design.md docs/plans/2026-09-28-declared-collection-members.md`
Expected: no output.

- [ ] **Step 4: The whole gate, cold**

Run: `find . -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete && pnpm nx run-many -t lint typecheck build test --skip-nx-cache`
Expected: `Successfully ran targets lint, typecheck, build, test for N projects`, with no `Failed tasks:`.

- [ ] **Step 5: Commit**

```bash
git add packages/response/README.md
git commit -m "docs(response): show a collection declaring its meta and links" -m "Refs: zeroxsolutions/travel#284
Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

### Task 5: PR, release, handoff

Every step here is outward-facing. Ask the human before each one: the push, the merge and the publish.

- [ ] **Step 1: Push and open the PR**

```bash
git push -u origin feat/declared-collection-members
gh pr create --repo zeroxsolutions/zeroxsolutions --base master --title "feat(response): let a collection response declare its meta and links" --body-file <body>
```

The body says what changes for a consumer (nothing until a route passes members), how it was verified (the gate line from Task 4), and `Refs: zeroxsolutions/travel#284`. It ends with the PR attribution line from the session's system reminder.

- [ ] **Step 2: After the merge, version**

In this worktree: `git fetch origin && git checkout --detach origin/master`.

Ask travel-69 whether a `db` release is in flight, so the two version commits do not race.

Run: `pnpm nx release version --projects=@zeroxsolutions/response --dry-run`
Expected: `response` 0.14.0 -> 0.15.0, with `jsonapi` and `server` taking a dependency patch. Anything else: stop and report.

Then run the same command without `--dry-run`. Read the version off its output. Do not predict it.

- [ ] **Step 3: Changelogs**

Run, once per versioned package, each with its own previous tag:

```bash
pnpm nx release changelog 0.15.0 --projects=@zeroxsolutions/response --from=@zeroxsolutions/response@0.14.0 --git-commit=false --git-tag=false
pnpm nx release changelog <jsonapi version> --projects=@zeroxsolutions/jsonapi --from=@zeroxsolutions/jsonapi@0.12.0 --git-commit=false --git-tag=false
pnpm nx release changelog <server version> --projects=@zeroxsolutions/server --from=@zeroxsolutions/server@0.4.0 --git-commit=false --git-tag=false
```

Commit the CHANGELOGs as `chore(release): changelogs for the declared collection members release`.

- [ ] **Step 4: Publish and push**

Run: `pnpm nx release publish --projects=@zeroxsolutions/response,@zeroxsolutions/jsonapi,@zeroxsolutions/server`, then `git push origin HEAD:master --follow-tags`.
Expected: `npm view @zeroxsolutions/response version` prints `0.15.0`. npm can take a minute to show a new version.

- [ ] **Step 5: Hand off**

Send travel-69 the three published versions for #283's adoption. Comment on travel#284 with the versions, noting that the travel half waits for #283. The item stays In progress on the board.
