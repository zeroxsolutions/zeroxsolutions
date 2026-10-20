# JSON:API Conformance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make `response`, `query`, `jsonapi`, `db` and `server` accept, answer and spell exactly what JSON:API 1.1
defines, closing the 25 findings of the spec.

**Architecture:** each finding is one failing spec case in its own package, then the smallest change that turns it
green. Tasks run in dependency order (`response`, `query`, `jsonapi`, `db`, `server`), so a package is finished before
anything that imports it changes. Each commit touches one package, and a breaking one carries `!` and a
`BREAKING CHANGE:` trailer. That is what makes nx compute the release table.

**Tech Stack:** TypeScript, zod 4.3.6, ts-japi 1.12.x, hono 4.12.27, @hono/zod-openapi, @hono/zod-validator 0.9.0,
drizzle-orm, vitest (globals), nx 23, pnpm.

**Spec:** `docs/specs/2026-09-28-jsonapi-conformance-design.md`

## Global Constraints

- Work in the worktree `.claude/worktrees/jsonapi-conformance` on branch `docs/jsonapi-conformance`. Never in the main
  checkout.
- Every commit names its paths (`git add <path> ...`), never `git add -A` or `git add .`.
- A commit message is written to a file and passed with `git commit -F <file>`.
- Every commit body ends with `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`.
- Each commit touches one package's files only. A breaking change uses `feat(<pkg>)!:` or `fix(<pkg>)!:` plus a
  `BREAKING CHANGE: <what>` trailer.
- Every file is plain ASCII.
- A single spec file runs with `pnpm --dir packages/<pkg> exec vitest run src/<file>.spec.ts`.
- A package's type check runs with `pnpm nx run @zeroxsolutions/<pkg>:typecheck`. It is the only thing that checks a
  `*.types.spec.ts` file.
- `@zeroxsolutions/response` imports nothing from hono or from `@zeroxsolutions/query`. `@zeroxsolutions/query` imports
  nothing from `@zeroxsolutions/response`.
- Versions after release: query 0.7.0, response 0.14.0, jsonapi 0.12.0, server 0.4.0, db 9.2.0. The release itself is
  Task 23 and needs the user's go-ahead before `publish`.

## Review Focus

1. **A filter value holding a comma in the long form.** `filter[f0][condition][value]=a,b` must stay one `equals`
   value. Only the shorthand splits. Pinned in Task 11.
2. **An empty shorthand item.** `filter[status]=open,` reads `in ['open', '']`. The field's own type then refuses `''`
   as a value, and nothing drops it silently. Pinned in Task 11.
3. **A clamped limit in the links.** `page[limit]=500` against `maxLimit` 100 walks the pages by 100 while every link
   still writes `page[limit]=500`. Pinned in Task 14.
4. **A 204 or a text body behind the negotiation middleware.** Neither may be relabelled
   `application/vnd.api+json`. Pinned in Task 20.
5. **A missing nested member in a body.** The pointer is the deepest path that exists in what was sent, never a
   member that does not exist. Pinned in Task 21.

---

## Package `response`

### Task 1: An error object carries at least one member (R5)

**Files:**

- Modify: `packages/response/src/errors/error-document.ts:18-31`
- Test: `packages/response/src/errors/error-document.spec.ts`, `packages/response/src/errors/to-error-document.spec.ts`

**Interfaces:**

- Produces: `errorObjectSchema` refuses `{}`, and `toErrorDocument([{}])` throws a `ZodError`.

- [ ] **Step 1: Write the failing tests**

Append to `error-document.spec.ts`:

```ts
describe('an error object', () => {
  it('is refused when it carries no member at all', () => {
    expect(errorObjectSchema.safeParse({}).success).toBe(false);
  });

  it('is read when it carries one member', () => {
    expect(errorObjectSchema.safeParse({ code: 'x' }).success).toBe(true);
  });
});
```

Append to `to-error-document.spec.ts`:

```ts
it('throws on an error object with no member, which the standard does not allow', () => {
  expect(() => toErrorDocument([{}])).toThrow();
});
```

Import `errorObjectSchema` from `./error-document.js` where the spec file does not import it yet.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --dir packages/response exec vitest run src/errors`
Expected: FAIL. The first case gets `true`, and the throw case does not throw.

- [ ] **Step 3: Implement**

Replace the `errorObjectSchema` declaration and its doc comment:

```ts
/** A single JSON:API error object: every member is optional, and at least one is present. */
export const errorObjectSchema = z
  .object({
    id: z.string(),
    links: errorLinksSchema,
    status: z.string(),
    code: z.string(),
    title: z.string(),
    detail: z.string(),
    source: errorSourceSchema,
    meta: metaSchema,
  })
  .partial()
  .refine((object) => Object.keys(object).length > 0, { message: 'An error object carries at least one member.' });
```

- [ ] **Step 4: Run the package**

Run: `pnpm --dir packages/response exec vitest run` and `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: PASS, with no type error where `ErrorObject` is inferred.

- [ ] **Step 5: Commit**

```bash
git add packages/response/src/errors/error-document.ts packages/response/src/errors/error-document.spec.ts packages/response/src/errors/to-error-document.spec.ts
git commit -F <message file>
```

Message: `fix(response)!: refuse an error object that carries no member`, with a body saying JSON:API requires at
least one member, and `BREAKING CHANGE: toErrorDocument throws on an empty error object.`

### Task 2: The document schemas read exactly the standard's members (R7)

**Files:**

- Modify: `packages/response/src/primitives.ts`, `packages/response/src/document.ts:51-112`,
  `packages/response/src/relationship.ts:95-103`, `packages/response/src/errors/error-document.ts:39-44`
- Test: `packages/response/src/document.spec.ts`, `packages/response/src/primitives.spec.ts`

**Interfaces:**

- Produces: `topLevelLinksSchema`, `relationshipLinksSchema` (both in `primitives.ts`, not exported from the index).
  `paginationLinksSchema` gains `describedby`, and `jsonApiObjectSchema` gains `ext` and `profile`. The TS interfaces
  `ResourceObject<A>` and the document interfaces keep `attributes` required, because every document this package
  serializes carries it. Only the schema a client parses with relaxes it.

- [ ] **Step 1: Write the failing tests** in `document.spec.ts`, reusing the resource the file already declares
      (called `students` below; use the file's own name):

```ts
describe('the document schemas read the standard as written', () => {
  const one = { type: 'students', id: 's1', attributes: { displayName: 'A', gradeLevel: 1 } };

  it('refuses a data document that also carries errors', () => {
    expect(students.document.safeParse({ data: one, errors: [{ code: 'x' }] }).success).toBe(false);
  });

  it('reads a resource object with no attributes member', () => {
    expect(students.document.safeParse({ data: { type: 'students', id: 's1' } }).success).toBe(true);
  });

  it('reads jsonapi.ext and jsonapi.profile', () => {
    const jsonapi = { version: '1.1', ext: ['https://example.com/e'], profile: ['https://example.com/p'] };
    expect(students.document.parse({ data: one, jsonapi }).jsonapi).toEqual(jsonapi);
  });

  it('reads a top-level describedby link', () => {
    const links = { self: '/s/s1', describedby: '/openapi.json' };
    expect(students.document.parse({ data: one, links }).links).toEqual(links);
  });

  it('reads pagination links on a relationship', () => {
    const relationship = { links: { related: '/s/s1/org', next: '/s/s1/org?page[offset]=20' } };
    // Use a resource in this file that declares a relationship, and its relationship name.
    expect(
      withRelationship.resourceObject.safeParse({ ...rowOf(withRelationship), relationships: { org: relationship } })
        .success,
    ).toBe(true);
  });

  it('refuses a relationship object that carries none of links, data and meta', () => {
    expect(
      withRelationship.resourceObject.safeParse({ ...rowOf(withRelationship), relationships: { org: {} } }).success,
    ).toBe(false);
  });
});
```

`withRelationship` and `rowOf` stand for a resource in the spec file that declares an `org` relationship, and a
resource object of it. Declare them at the top of the describe block if the file has none:

```ts
const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
const withRelationship = jsonApiResource('members', z.object({ name: z.string() }), {
  relationships: {
    org: toOne(
      () => orgs,
      (row) => row.org,
    ),
  },
});
const rowOf = (_: unknown) => ({ type: 'members', id: 'm1', attributes: { name: 'A' } });
```

In `error-document.spec.ts`, add:

```ts
it('refuses an error document that also carries data', () => {
  expect(errorDocumentSchema.safeParse({ errors: [{ code: 'x' }], data: null }).success).toBe(false);
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `pnpm --dir packages/response exec vitest run src/document.spec.ts src/errors/error-document.spec.ts`
Expected: FAIL on each new case. `errors`/`data` are stripped rather than refused, `attributes` is required, and
`ext`, `profile`, `describedby` and `next` are stripped.

- [ ] **Step 3: Implement**

In `primitives.ts`:

```ts
/** A document's own top-level `self`/`related`, plus the description of the document itself. */
export const topLevelLinksSchema = resourceLinksSchema.extend({ describedby: linkSchema.optional() });

/** Collection pagination links, plus the description of the document itself. */
export const paginationLinksSchema = z.object({
  self: linkSchema.optional(),
  first: linkSchema.optional(),
  prev: linkSchema.optional(),
  next: linkSchema.optional(),
  last: linkSchema.optional(),
  describedby: linkSchema.optional(),
});

/** A relationship's links: its own `self`/`related`, and the pages of a to-many linkage. */
export const relationshipLinksSchema = resourceLinksSchema.extend({
  first: linkSchema.optional(),
  last: linkSchema.optional(),
  prev: linkSchema.optional(),
  next: linkSchema.optional(),
});

/** The top-level `jsonapi` member: the version this document is written to, the extensions and profiles it applies. */
export const jsonApiObjectSchema = z.object({
  version: z.string().optional(),
  ext: z.array(z.string()).optional(),
  profile: z.array(z.string()).optional(),
  meta: metaSchema.optional(),
});
```

`paginationLinksSchema` and `jsonApiObjectSchema` replace their existing declarations, and keep their doc comments'
first lines.

In `document.ts`:

- In `resourceObjectSchema`, write `attributes: attributes.optional(),`.
- In `resourceDocumentSchema`, write `links: topLevelLinksSchema.optional(),` and add `errors: z.never().optional(),`.
- In `collectionDocumentSchema`, add `errors: z.never().optional(),`.

A `z.never()` member is refused whenever it is present, which a stripping `z.object` would otherwise drop unseen.

In `relationship.ts`, rewrite `relationshipSchema`:

```ts
export function relationshipSchema<C>(def: RelationshipDef<C>): ZodType {
  const identifier = resourceIdentifierSchema.extend({ type: z.literal(def.related().type) });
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
```

In `error-document.ts`, add `data: z.never().optional(),` to `errorDocumentSchema`.

- [ ] **Step 4: Run the package**

Run: `pnpm --dir packages/response exec vitest run` and `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: PASS. If a serialized document now fails its own schema because ts-japi wrote a relationship as `{}`, read
the failing case before changing anything. The standard forbids that output, so the serializer is what gets fixed:
drop an empty relationship object from `relationships` in `serialize.ts`'s `stamped` step, and add a case for it.

- [ ] **Step 5: Commit**

Paths: the four source files and the two spec files. Message:
`fix(response)!: read only the document members the standard defines`, with the trailer
`BREAKING CHANGE: a data document carrying errors, an error document carrying data, and an empty relationship object are refused.`

### Task 3: A primary resource never repeats in `included` (R1)

**Files:**

- Modify: `packages/response/src/serialize.ts:108-152`
- Test: `packages/response/src/serialize.spec.ts`

- [ ] **Step 1: Write the failing test** in `serialize.spec.ts`:

```ts
it('drops from included a resource that is already primary data', async () => {
  const people = jsonApiResource('people', z.object({ name: z.string() }), {
    relationships: {
      friend: toOne(
        () => people,
        (row) => row.friend,
      ),
    },
  });
  const doc = await people.serializeMany(
    [
      { id: 'p1', name: 'A', friend: { id: 'p2', name: 'B' } },
      { id: 'p2', name: 'B', friend: { id: 'p1', name: 'A' } },
    ],
    undefined,
    { include: ['friend'] },
  );
  expect(JSON.parse(JSON.stringify(doc)).included ?? []).toEqual([]);
});
```

Import `jsonApiResource` from `./resource.js`, `toOne` from `./relationship.js` and `z` from `zod` where the file
lacks them.

- [ ] **Step 2: Run and watch it fail**

Run: `pnpm --dir packages/response exec vitest run src/serialize.spec.ts`
Expected: FAIL, `included` holds `p1` and `p2`.

- [ ] **Step 3: Implement.** Add to `serialize.ts`, and apply it after `includedAsLoaded` in both `serializeResource`
      and `serializeCollection` (`withoutPrimary(includedAsLoaded(...))`):

```ts
/** The `type` and `id` pair a resource object is identified by. */
const identity = (resource: { type: string; id: string }): string => JSON.stringify([resource.type, resource.id]);

/**
 * Drops from `included` every resource already present as primary data. A compound document carries one resource
 * object per type and id, and a client indexing both members by that pair reads the second as a conflict.
 */
function withoutPrimary(document: Partial<DataDocument<Row>>): Partial<DataDocument<Row>> {
  if (document.included === undefined || document.data == null) return document;
  const data = Array.isArray(document.data) ? document.data : [document.data];
  const primary = new Set(data.map(identity));
  return { ...document, included: document.included.filter((resource) => !primary.has(identity(resource))) };
}
```

- [ ] **Step 4: Run the package.** `pnpm --dir packages/response exec vitest run`. Expected: PASS.

- [ ] **Step 5: Commit.** Paths: `serialize.ts` and `serialize.spec.ts`. Message:
      `fix(response): keep a primary resource out of included`.

### Task 4: Every id is a string (R2)

**Files:**

- Modify: `packages/response/src/serialize.ts:5-6`, `packages/response/src/resource.ts:127-139`,
  `packages/response/src/document-load.ts:21-31,68-70`
- Test: `packages/response/src/resource.spec.ts`, `packages/response/src/document-load.spec.ts`,
  `packages/response/src/resource-literals.types.spec.ts`

**Interfaces:**

- Produces: `export interface Row { id: string; [member: string]: unknown }` in `serialize.ts`. `stamped`,
  `includedAsLoaded`, `withoutPrimary` and the return types of `serializeResource` and `serializeCollection` take
  `Record<string, unknown>` instead of `Row`, because a document is not a row.

- [ ] **Step 1: Write the failing tests**

In `resource.spec.ts`:

```ts
describe('a row id that is not a string', () => {
  it('throws naming the resource type, rather than publishing a numeric id', async () => {
    await expect(orgs.serialize({ id: 7, name: 'A' } as never)).rejects.toThrow(TypeError);
    await expect(orgs.serialize({ id: 7, name: 'A' } as never)).rejects.toThrow('orgs');
  });

  it('throws on an embedded related row whose id is not a string', async () => {
    const withOrg = jsonApiResource('members', z.object({}), {
      relationships: {
        org: toOne(
          () => orgs,
          () => ({ id: 1, name: 'A' }),
        ),
      },
    });
    await expect(withOrg.serialize({ id: 'm1' })).rejects.toThrow(TypeError);
  });
});
```

In `document-load.spec.ts`, using the file's loaded-relationship fixture (a resource whose relationship declares
`load`):

```ts
it('throws on a foreign key that is not a string, rather than answering data: null', async () => {
  await expect(
    placesWithLoadedRegion.serialize({ id: 'pl_1', name: 'x', regionId: 5 }, { include: ['region'] }, context),
  ).rejects.toThrow(TypeError);
});

it('throws on a loaded row whose id is not a string', async () => {
  // A loader answering { id: 5 } for the id it was asked.
});
```

Write the second case with the file's own loader fixture, answering `[{ id: 5 }]`. Where no fixture exists, declare
one inline with `toOne(() => regions, (row) => row.regionId, { load: async () => [{ id: 5 } as never] })`.

In `resource-literals.types.spec.ts`:

```ts
// @ts-expect-error a row's id is a string
void orgs.serialize({ id: 1, name: 'A' });
```

- [ ] **Step 2: Run and watch them fail.**
      Run `pnpm --dir packages/response exec vitest run` and `pnpm nx run @zeroxsolutions/response:typecheck`.
      Expected: FAIL. No throw at runtime, and an unused `@ts-expect-error` in the type check.

- [ ] **Step 3: Implement**

In `serialize.ts`:

```ts
/** One row as a serializer hands it over. Its `id` is the resource id, which the standard makes a string. */
export interface Row {
  id: string;
  [member: string]: unknown;
}

/**
 * Refuses a row whose id is not a string at runtime. The type is the defence that matters: on a create this fires
 * after the write committed, so it only stops a wrong document from going out.
 *
 * @throws TypeError naming the resource type
 */
export function assertRowId(type: string, row: unknown): void {
  const id = (row as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') {
    throw new TypeError(`A "${type}" row carries a ${typeof id} id; a JSON:API id is a string.`);
  }
}
```

Retype `stamped`, `includedAsLoaded`, `withoutPrimary`, `serializeResource` and `serializeCollection` over documents
as `Record<string, unknown>`. Only row parameters keep `Row`.

In `resource.ts`:

- Call `assertRowId(type, row)` at the top of `serialize`, and on every row at the top of `serializeMany`.
- In the Relator callback, assert every row the relationship answers before returning it:

```ts
async (row): Promise<Row | Row[] | null> => {
  const related = def.load === undefined ? (def.read(row) as Row | Row[] | null) : loadedRelated(def, row, loaded);
  for (const one of Array.isArray(related) ? related : related === null ? [] : [related]) {
    assertRowId(def.related().type, one);
  }
  return related;
},
```

In `document-load.ts`:

- `readIds(value, type)` keeps `null` and `undefined` as "asks for nothing", and throws `TypeError` via
  `assertRowId(type, { id: one })` on every other non-string.
- `loadRelated` calls `assertRowId(type, row)` on each loaded row instead of skipping it.
- Pass `def.related().type` at each `readIds` call site.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS. A fixture elsewhere in the specs whose id is a number
      is a defect in that fixture: change it to a string.

- [ ] **Step 5: Commit.** Paths: the three source files and three spec files. Message:
      `fix(response)!: refuse a resource id that is not a string`, trailer
      `BREAKING CHANGE: Row['id'] is typed string, and serializing a row, embedded row or foreign key whose id is not a string throws TypeError.`

### Task 5: A declaration obeys the field namespace and the member-name rules (R3, R4, R6)

**Files:**

- Create: `packages/response/src/member-name.ts`
- Modify: `packages/response/src/resource.ts:93-104`
- Test: `packages/response/src/resource.spec.ts`, `packages/response/src/resource-literals.types.spec.ts`

**Interfaces:**

- Produces: `isMemberName(name: string): boolean` in `member-name.ts`, not exported from the index. `jsonApiResource`
  throws `Error` at declaration.

- [ ] **Step 1: Write the failing tests** in `resource.spec.ts`:

```ts
describe('a declaration the standard does not allow', () => {
  const orgsRef = () => orgs;

  it.each(['type', 'id'])('throws on an attribute named %p', (name) => {
    expect(() => jsonApiResource('things', z.object({ [name]: z.string() }))).toThrow(name);
  });

  it('throws on a relationship named id', () => {
    expect(() =>
      jsonApiResource('things', z.object({}), { relationships: { id: toOne(orgsRef, () => null) } }),
    ).toThrow('id');
  });

  it('throws on an attribute and a relationship sharing a name', () => {
    expect(() =>
      jsonApiResource('things', z.object({ org: z.string() }), { relationships: { org: toOne(orgsRef, () => null) } }),
    ).toThrow('org');
  });

  it.each(['a.b', '-a', 'a-', '', 'a/b'])('throws on the member name %p at any depth', (name) => {
    expect(() => jsonApiResource('things', z.object({ outer: z.object({ [name]: z.string() }) }))).toThrow();
  });

  it('throws on a type that is not a member name', () => {
    expect(() => jsonApiResource('bad.type', z.object({}))).toThrow('bad.type');
  });

  it.each([
    ['orgId', 'one'],
    ['org_id', 'one'],
    ['orgIds', 'many'],
    ['org_ids', 'many'],
  ] as const)('throws on the foreign-key attribute %p beside its relationship', (attribute, cardinality) => {
    const relationship = cardinality === 'one' ? toOne(orgsRef, () => null) : toMany(orgsRef, () => []);
    expect(() =>
      jsonApiResource('things', z.object({ [attribute]: z.string() }), { relationships: { org: relationship } }),
    ).toThrow(attribute);
  });

  it('accepts a space, a hyphen and an underscore inside a name', () => {
    expect(() =>
      jsonApiResource('things', z.object({ 'a b': z.string(), 'a-b': z.string(), a_b: z.string() })),
    ).not.toThrow();
  });
});
```

In `resource-literals.types.spec.ts`:

```ts
// @ts-expect-error an attribute cannot be named id
void jsonApiResource('things', z.object({ id: z.string() }));
// @ts-expect-error an attribute and a relationship cannot share a name
void jsonApiResource('things', z.object({ org: z.string() }), {
  relationships: {
    org: toOne(
      () => orgs,
      () => null,
    ),
  },
});
```

- [ ] **Step 2: Run and watch them fail** (vitest for the package, then the typecheck target).

- [ ] **Step 3: Implement**

`member-name.ts`:

```ts
/** Characters a member name may start or end with: the standard's globally allowed characters. */
const GLOBAL = 'a-zA-Z0-9\\u0080-\\u{10FFFF}';

/** Additionally allowed between the first and last character: hyphen, low line and space. */
const MIDDLE = '\\-_ ';

const MEMBER_NAME = new RegExp(`^[${GLOBAL}](?:[${GLOBAL}${MIDDLE}]*[${GLOBAL}])?$`, 'u');

/** Whether a string is a legal JSON:API member name. */
export function isMemberName(name: string): boolean {
  return MEMBER_NAME.test(name);
}
```

`@zeroxsolutions/query` has the same regex in `bracket-params.ts`. It is copied here because `response` may not import
`query`, and each copy serves its own package.

In `resource.ts`, add the type guard and the runtime check:

```ts
/** A relationship map's own names, and none where the map is the empty default. */
type RelationshipName<R> = string extends keyof R ? never : keyof R & string;

/**
 * `never` where a name breaks the standard's one field namespace (an attribute or relationship named `type` or `id`,
 * or a name that is both), which turns the declaring call into a compile error.
 */
type FieldNamespace<A extends ZodObject, R> = [
  (keyof A['shape'] & string & ('type' | 'id' | RelationshipName<R>)) | (RelationshipName<R> & ('type' | 'id')),
] extends [never]
  ? unknown
  : never;

/** Steps past the wrappers that change presence, not shape, as a declaration's schemas nest. */
function membersOf(schema: ZodType): ZodType[] {
  const def = schema.def as { type: string; innerType?: ZodType; element?: ZodType; options?: ZodType[] };
  if (def.innerType) return membersOf(def.innerType);
  if (def.type === 'array' && def.element) return membersOf(def.element);
  if (def.type === 'union' && def.options) return def.options.flatMap(membersOf);
  return [schema];
}

/** Every member name an attribute schema declares, at every depth. */
function memberNames(schema: ZodType): string[] {
  return membersOf(schema).flatMap((member) =>
    member instanceof z.ZodObject
      ? Object.entries(member.shape as Record<string, ZodType>).flatMap(([name, inner]) => [
          name,
          ...memberNames(inner),
        ])
      : [],
  );
}

/**
 * @throws Error on a type or member name the standard does not allow, a name outside the one field namespace, or an
 *   attribute that republishes a relationship's own reference as a foreign key
 */
function assertDeclaration(
  type: string,
  attributes: ZodObject,
  relationships: Readonly<Record<string, RelationshipDef<never, never>>>,
): void {
  if (!isMemberName(type)) throw new Error(`"${type}" is not a legal JSON:API type.`);
  const attributeNames = Object.keys(attributes.shape);
  for (const name of [...memberNames(attributes), ...Object.keys(relationships)]) {
    if (!isMemberName(name)) throw new Error(`"${name}" is not a legal JSON:API member name on "${type}".`);
  }
  for (const name of [...attributeNames, ...Object.keys(relationships)]) {
    if (name === 'type' || name === 'id') throw new Error(`"${type}" cannot declare a field named "${name}".`);
  }
  for (const [name, def] of Object.entries(relationships)) {
    if (attributeNames.includes(name))
      throw new Error(`"${type}" declares "${name}" as an attribute and a relationship.`);
    const keys = def.cardinality === 'one' ? [`${name}Id`, `${name}_id`] : [`${name}Ids`, `${name}_ids`];
    const foreignKey = keys.find((key) => attributeNames.includes(key));
    if (foreignKey)
      throw new Error(`"${type}" publishes "${foreignKey}"; the "${name}" relationship already carries it.`);
  }
}
```

Change the signature's second parameter to `attributes: A & FieldNamespace<A, R>`, and call
`assertDeclaration(type, attributes, relationships)` right after `relationships` is computed. Import `z` as a value
(`import { z } from 'zod'`) and `isMemberName`.

If `A` stops being inferred through the intersection (the type tests then show `ZodObject` instead of the literal
shape), move the guard to the options parameter instead, `options: ResourceOptions<R> & FieldNamespace<A, R> = {}`,
and keep `attributes: A`.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS, and every existing declaration in the specs still
      compiles.

- [ ] **Step 5: Commit.** Paths: `member-name.ts`, `resource.ts` and the two spec files. Message:
      `feat(response)!: refuse a declaration the standard's field rules forbid`, trailer
      `BREAKING CHANGE: jsonApiResource throws, and fails to compile, on a field named type or id, a name shared by an attribute and a relationship, an illegal member name, or a foreign-key attribute beside its relationship.`

### Task 6: A created resource answers with its location (R9)

**Files:**

- Create: `packages/response/src/created-response.ts`
- Modify: `packages/response/src/index.ts`
- Test: `packages/response/src/created-response.spec.ts`

**Interfaces:**

- Produces:
  `createdResponse<D extends { data: { links?: { self?: Link } } }>(document: D, location: string): readonly [D, 201, { Location: string }]`.
  A route writes `return c.json(...createdResponse(document, location));`. hono's `c.json(object, status, headers)`
  takes the three in that order, so `response` still needs no hono import.

- [ ] **Step 1: Write the failing test** `created-response.spec.ts`:

```ts
import { createdResponse } from './created-response.js';

describe('createdResponse', () => {
  const document = { data: { type: 'trips', id: 't1', attributes: {}, links: { self: '/trips/t1' } } };

  it('answers the document, 201 and the Location header, in the order c.json takes them', () => {
    expect(createdResponse(document, '/trips/t1')).toEqual([document, 201, { Location: '/trips/t1' }]);
  });

  it('answers a document whose resource carries no self link', () => {
    const bare = { data: { type: 'trips', id: 't1', attributes: {} } };
    expect(createdResponse(bare, '/trips/t1')[2]).toEqual({ Location: '/trips/t1' });
  });

  it('throws when the self link and the location differ, which the standard forbids', () => {
    expect(() => createdResponse(document, '/trips/t2')).toThrow('/trips/t2');
  });

  it('reads the href of a self link object', () => {
    const linked = { data: { ...document.data, links: { self: { href: '/trips/t1' } } } };
    expect(() => createdResponse(linked, '/trips/t1')).not.toThrow();
  });
});
```

- [ ] **Step 2: Run and watch it fail.**
      `pnpm --dir packages/response exec vitest run src/created-response.spec.ts`. Expected: FAIL, the module does not
      exist.

- [ ] **Step 3: Implement** `created-response.ts`:

```ts
import type { Link } from './primitives.js';

/** Where a link points, whichever of the standard's forms it takes. */
const hrefOf = (link: Link | undefined): string | undefined =>
  link === null || link === undefined ? undefined : typeof link === 'string' ? link : link.href;

/**
 * The arguments of a 201 that created `document`'s resource: the document, the status, and the `Location` the standard
 * asks a 201 to carry. Spread into `c.json(...)`.
 *
 * @throws Error when the resource's `self` link names another location, since the standard requires the two to match
 */
export function createdResponse<D extends { data: { links?: { self?: Link } } }>(
  document: D,
  location: string,
): readonly [D, 201, { Location: string }] {
  const self = hrefOf(document.data.links?.self);
  if (self !== undefined && self !== location) {
    throw new Error(`The created resource's self link "${self}" differs from its Location "${location}".`);
  }
  return [document, 201, { Location: location }] as const;
}
```

Add `export { createdResponse } from './created-response.js';` to `index.ts`, after the `api-response` export.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Paths: the new module, its spec, and `index.ts`. Message:
      `feat(response): answer a created resource with its location`.

## Package `query`

### Task 7: The page family and a bare filter refuse what they cannot read (Q1)

**Files:**

- Modify: `packages/query/src/bracket-params.ts:88-113`, `packages/query/src/query-parser.ts:16-30`
- Test: `packages/query/src/bracket-params.spec.ts`, `packages/query/src/query-parser.spec.ts`

- [ ] **Step 1: Write the failing tests**

In `bracket-params.spec.ts`:

```ts
describe('unprocessableQueryParams in the page family', () => {
  it.each(['page', 'page[number]', 'page[size]', 'page[offset][x]', 'filter'])('names %p', (name) => {
    expect(unprocessableQueryParams([name])).toEqual([name]);
  });

  it.each(['page[offset]', 'page[limit]', 'filter[name]', 'filter[f0][condition][path]'])('passes %p', (name) => {
    expect(unprocessableQueryParams([name])).toEqual([]);
  });
});
```

In `query-parser.spec.ts`, using the file's `refusal` helper:

```ts
describe('a page value it cannot read', () => {
  it.each([
    ['page[offset]', 'x'],
    ['page[offset]', '-1'],
    ['page[offset]', '1.5'],
    ['page[offset]', ''],
    ['page[limit]', '0'],
    ['page[limit]', '-5'],
    ['page[limit]', 'ten'],
    ['page[limit]', '0x10'],
  ])('refuses %p=%p, naming it', (name, value) => {
    expect(refusal({ [name]: value }).parameter).toBe(name);
  });

  it('still clamps a limit past maxLimit', () => {
    expect(parse({ 'page[limit]': '500' }).limit).toBe(50);
  });

  it('refuses page[number] rather than answering page one', () => {
    expect(refusal({ 'page[number]': '2' }).parameter).toBe('page[number]');
  });
});
```

Any existing case asserting a fallback to the default for a bad value (for example `page[limit]=abc` giving 20) now
contradicts the spec. Delete it in this commit.

- [ ] **Step 2: Run and watch them fail.**
      `pnpm --dir packages/query exec vitest run src/bracket-params.spec.ts src/query-parser.spec.ts`

- [ ] **Step 3: Implement**

In `bracket-params.ts`, replace the families and the loop:

```ts
/** The one family this standard leaves the server to define, a base name that takes bracketed segments. */
const FILTER_FAMILY = 'filter';

/** The page members this package's strategy reads, which are the only ones in the `page` family it can process. */
const PAGE_NAMES = ['page[offset]', 'page[limit]'] as const;

/** A fieldset names one type, and nothing nests inside it. */
const FIELDS_KEY = /^fields\[([^[\]]+)\]$/u;

export function unprocessableQueryParams(names: Iterable<string>): string[] {
  const rejected: string[] = [];
  for (const name of names) {
    if ((SPEC_NAMES as readonly string[]).includes(name)) continue;
    if ((PAGE_NAMES as readonly string[]).includes(name)) continue;
    if (name !== FILTER_FAMILY && isInFamily(name, FILTER_FAMILY)) continue;
    const type = FIELDS_KEY.exec(name)?.[1];
    if (type !== undefined && isMemberName(type)) continue;
    rejected.push(name);
  }
  return rejected;
}
```

This also closes Q2 (Task 8 only adds its cases). Update the doc comment above it: a bare `filter` and every `page`
member other than the two are refused.

In `query-parser.ts`, replace `intOrNaN` and `parsePagination`:

```ts
const OFFSET = /^\d+$/u;
const LIMIT = /^[1-9]\d*$/u;

/**
 * Reads `page[offset]` (a decimal integer from 0) and `page[limit]` (from 1). Any other text is refused rather than
 * read as the default, which would answer a page the client did not ask for. A `limit` past `maxLimit` is clamped,
 * and the document's `meta.page` states the one used.
 *
 * @throws {@link QueryNotPermitted} naming the member that is not such an integer
 */
function parsePagination(raw: Record<string, string | undefined>, bounds: PaginationBounds = {}): Pagination {
  const { defaultLimit = 20, maxLimit = 100 } = bounds;
  const offset = raw['page[offset]'];
  const limit = raw['page[limit]'];
  if (offset !== undefined && !OFFSET.test(offset)) {
    throw new QueryNotPermitted('page[offset]', 'page[offset] is a whole number from 0.');
  }
  if (limit !== undefined && !LIMIT.test(limit)) {
    throw new QueryNotPermitted('page[limit]', 'page[limit] is a whole number from 1.');
  }
  return {
    offset: offset === undefined ? 0 : Number(offset),
    limit: limit === undefined ? defaultLimit : Math.min(Number(limit), maxLimit),
  };
}
```

Remove the now-unused `z` import from `query-parser.ts` if nothing else uses it.

- [ ] **Step 4: Run the package**, vitest plus `pnpm nx run @zeroxsolutions/query:typecheck`. Expected: PASS.

- [ ] **Step 5: Commit.** Paths: the two sources and two specs. Message:
      `fix(query)!: refuse a page member or value the strategy cannot read`, trailer
      `BREAKING CHANGE: page members other than offset and limit, a bare filter, and a page value that is not a whole number in range answer QueryNotPermitted instead of the default.`

### Task 8: A malformed fieldset key is refused (Q2)

**Files:**

- Test: `packages/query/src/bracket-params.spec.ts`, `packages/query/src/query-parser.spec.ts`

Task 7 already implemented the pattern. This task pins it.

- [ ] **Step 1: Write the tests**

```ts
it.each(['fields', 'fields[]', 'fields[a][b]', 'fields[a.b]'])('names the malformed fieldset key %p', (name) => {
  expect(unprocessableQueryParams([name])).toEqual([name]);
});
```

In `query-parser.spec.ts`: `expect(refusal({ 'fields[links][x]': 'a' }).parameter).toBe('fields[links][x]');`

- [ ] **Step 2: Run.** Expected: PASS against Task 7's code. Revert Task 7's `FIELDS_KEY` locally to confirm that
      `fields[a][b]` then passes, which proves the test bites. Restore it.

- [ ] **Step 3: Commit.** Paths: the two specs. Message: `test(query): pin the refusal of a malformed fieldset key`.

### Task 9: `include` and `sort` on an endpoint that supports neither are refused (Q3)

**Files:**

- Modify: `packages/query/src/guard-query.ts:99-129`, `packages/query/src/query-parser.ts:97-125`
- Test: `packages/query/src/guard-query.spec.ts`, `packages/query/src/query-parser.spec.ts`

- [ ] **Step 1: Write the failing tests** in `query-parser.spec.ts`:

```ts
describe('a family the endpoint does not support', () => {
  it.each([{ include: '' }, { include: 'owner' }])('refuses include %p where nothing is includable', (raw) => {
    expect(() => parseCollectionQuery(raw, { ...permits, include: [] })).toThrow(QueryNotPermitted);
  });

  it.each([{ sort: '' }, { sort: 'name' }])('refuses sort %p where nothing is sortable', (raw) => {
    expect(() => parseCollectionQuery(raw, { ...permits, sortable: [] })).toThrow(QueryNotPermitted);
  });

  it('keeps an empty include as a request for a compound document where include is supported', () => {
    expect(parse({ include: '' }).include).toEqual([]);
  });
});
```

In `guard-query.spec.ts`:

```ts
it('refuses an include on a read-one that permits none', () => {
  expect(() => guardResourceQuery({ fields: {}, include: [] }, {})).toThrow(QueryNotPermitted);
});
```

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement**

In `guardDocumentShape`, before the include loop:

```ts
if (parsed.include !== undefined && include.length === 0) {
  throw refuse('include', 'This endpoint does not support include.');
}
```

In `parseCollectionQuery`, after the unprocessable check:

```ts
if (raw['sort'] !== undefined && (permits.sortable ?? []).length === 0) {
  throw new QueryNotPermitted('sort', 'This endpoint does not support sort.');
}
```

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Paths: two sources, two specs. Message:
      `fix(query)!: refuse include and sort where the endpoint supports neither`, trailer
      `BREAKING CHANGE: an include or sort key, even empty, answers QueryNotPermitted on an endpoint that permits none.`

### Task 10: A refusal names the key the client sent (S3, query half)

**Files:**

- Modify: `packages/query/src/filter.ts:10-15`, `packages/query/src/filter-params.ts:31-40,100-106`,
  `packages/query/src/guard-query.ts:51-69,72-86,162-181`
- Test: `packages/query/src/query-parser.spec.ts`

**Interfaces:**

- Produces: `RawFilterCondition` gains `parameter?: string` (the key the condition was read from) and
  `shorthand?: boolean`. The guard strips both, so no guarded condition carries them.

- [ ] **Step 1: Write the failing tests**

```ts
describe('the parameter a filter refusal names', () => {
  it('names the shorthand key', () => {
    expect(refusal({ 'filter[secret]': 'x' }).parameter).toBe('filter[secret]');
  });

  it('names the long-form label', () => {
    expect(
      refusal({
        'filter[f3][condition][path]': 'name',
        'filter[f3][condition][operator]': 'gt',
        'filter[f3][condition][value]': 'x',
      }).parameter,
    ).toBe('filter[f3]');
  });

  it('names the key of a value its type refuses', () => {
    expect(
      refusal({
        'filter[f0][condition][path]': 'price',
        'filter[f0][condition][operator]': 'gt',
        'filter[f0][condition][value]': 'abc',
      }).parameter,
    ).toBe('filter[f0]');
  });

  it('carries no parameter member into the guarded condition', () => {
    expect(parse({ 'filter[name]': 'x' }).filter).toEqual([{ field: 'name', operator: 'equals', value: 'x' }]);
  });
});
```

- [ ] **Step 2: Run and watch them fail.** The refusals name `filter`.

- [ ] **Step 3: Implement**

In `filter.ts`, extend `RawFilterCondition`:

```ts
export interface RawFilterCondition {
  field: string;
  operator: string;
  value: unknown;
  /** The query key this condition was read from, which a refusal names. */
  parameter?: string;
  /** Read from `filter[<name>]=...`, which carries no operator of its own. */
  shorthand?: boolean;
}
```

In `filter-params.ts`, set `parameter: \`filter[${label}]\``in`readCondition`'s result, and
`parameter: \`filter[${label}]\`, shorthand: true` on the shorthand node.

In `guard-query.ts`:

- `typeValue(type, value, field, parameter)` passes `parameter` to `refuse`.
- `assertRequires` refuses with `node.parameter ?? 'filter'`.
- `guardCondition` begins `const { parameter = 'filter', shorthand: _shorthand, ...condition } = raw;`, rename its
  argument to `raw`, and uses `parameter` in its three refusals.

- [ ] **Step 4: Run the package, both targets.** Existing cases that expect `parameter: 'filter'` for a leaf refusal
      now contradict the spec. Update them to the key.

- [ ] **Step 5: Commit.** Paths: three sources, the spec, and any spec updated. Message:
      `fix(query)!: name the filter key a refusal comes from`, trailer
      `BREAKING CHANGE: QueryNotPermitted.parameter names filter[<name>] or filter[<label>] instead of filter.`

### Task 11: A comma list in the shorthand is `in` (Q4, parser and guard)

**Files:**

- Modify: `packages/query/src/filter-params.ts:100-106`, `packages/query/src/guard-query.ts` (in `guardCondition`)
- Test: `packages/query/src/filter-params.spec.ts`, `packages/query/src/query-parser.spec.ts`

- [ ] **Step 1: Write the failing tests** in `query-parser.spec.ts`:

```ts
describe('the shorthand comma list', () => {
  const listed = {
    filterable: {
      status: { operators: ['equals', 'in'] },
      activity: { operators: ['in'] },
      name: { operators: ['equals'] },
    },
  } as const;

  it('reads a,b as in', () => {
    expect(parseCollectionQuery({ 'filter[status]': 'open,closed' }, listed).filter).toEqual([
      { field: 'status', operator: 'in', value: ['open', 'closed'] },
    ]);
  });

  it('reads one value as equals where the name grants equals', () => {
    expect(parseCollectionQuery({ 'filter[status]': 'open' }, listed).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'open' },
    ]);
  });

  it('reads one value as in [a] where the name grants only in', () => {
    expect(parseCollectionQuery({ 'filter[activity]': 'beach' }, listed).filter).toEqual([
      { field: 'activity', operator: 'in', value: ['beach'] },
    ]);
  });

  it('refuses a comma list on a name that does not grant in', () => {
    expect(() => parseCollectionQuery({ 'filter[name]': 'a,b' }, listed)).toThrow(QueryNotPermitted);
  });

  it('never splits the long form', () => {
    expect(
      parseCollectionQuery({ 'filter[f0][condition][path]': 'name', 'filter[f0][condition][value]': 'a,b' }, listed)
        .filter,
    ).toEqual([{ field: 'name', operator: 'equals', value: 'a,b' }]);
  });

  it('keeps an empty item for the field type to judge', () => {
    const typed = { filterable: { status: { operators: ['in'], type: z.enum(['open', 'closed']) } } } as const;
    expect(() => parseCollectionQuery({ 'filter[status]': 'open,' }, typed)).toThrow(QueryNotPermitted);
  });
});
```

In `filter-params.spec.ts`, assert that `parseFilterTree({ 'filter[a]': 'x,y' })` gives
`[{ field: 'a', operator: 'in', value: ['x', 'y'], parameter: 'filter[a]', shorthand: true }]`.

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement**

In `filter-params.ts`, replace the shorthand push:

```ts
if (!isBranch(node)) {
  const parameter = `filter[${label}]`;
  const items = node.split(',');
  declared.push({
    node:
      items.length > 1
        ? { field: label, operator: 'in', value: items, parameter, shorthand: true }
        : { field: label, operator: SHORTHAND_OPERATOR, value: node, parameter, shorthand: true },
    memberOf: undefined,
  });
  continue;
}
```

Update the doc comment on `SHORTHAND_OPERATOR` and on `parseFilterTree`: one shorthand value means `equals`, and a
comma list means `in`.

In `guard-query.ts`'s `guardCondition`, right after `declared` is found:

```ts
// One shorthand value on a name granting `in` alone asks for that one member.
const condition =
  shorthand && leaf.operator === 'equals' && !declared.operators.includes('equals') && declared.operators.includes('in')
    ? { ...leaf, operator: 'in', value: [leaf.value] }
    : leaf;
```

Rename the destructured rest from Task 10 to `leaf` (`guardCondition` already has a `read` for the `filterItem` parse),
and keep the name `condition` for everything after this line.

- [ ] **Step 4: Run the package, both targets.** A case that sends a literal comma through the shorthand of an
      equals-only name now contradicts the spec. Move its value to the long form.

- [ ] **Step 5: Commit.** Message: `feat(query)!: read a shorthand comma list as in`, trailer
      `BREAKING CHANGE: filter[<name>]=a,b reads as in; an equals-only name refuses it, and a literal comma goes in the long form.`

### Task 12: The schema declares the shorthand key for `in` (Q4, schema)

**Files:**

- Modify: `packages/query/src/client-query.ts:107-110`, `packages/query/src/query-schema.ts:40-45,143-148`
- Test: `packages/query/src/query-schema.spec.ts`, `packages/query/src/query-schema.types.spec.ts`

**Interfaces:**

- Produces: `ShorthandPathOf<P>` (paths granting `equals` or `in`) and `ShorthandValueOf<P, F>` (`CommaList` of the
  wire value where `in` is granted), both exported from `client-query.ts`. `EqualsPathOf` stays exported unchanged.

- [ ] **Step 1: Write the failing tests**

In `query-schema.types.spec.ts`, over a permit list declared through `permitsFor` whose `activities` grants only
`['in']`:

```ts
const inOnly: CollectionQueryInput<typeof permits> = { 'filter[activities]': 'beach,diving' };
void inOnly;
```

The existing `noEquals` case (a name without `equals` refused as a shorthand key) must change here. A name granting
`in` now takes the key. Keep the refusal for a name granting neither, for example one granting only `gt`.

In `query-schema.spec.ts`:

```ts
it('declares the shorthand key of an in-only name as a comma list in the document', () => {
  const schema = collectionQuerySchema(permitsWithInOnly);
  // Read the parameter the way the file's existing `named(...)` helper does.
  expect(named('filter[activities]')).toMatchObject({ type: 'array', param: { style: 'form', explode: false } });
});
```

- [ ] **Step 2: Run and watch them fail** (typecheck for the type case, vitest for the document case).

- [ ] **Step 3: Implement**

In `client-query.ts`, replace `EqualsPathOf`'s neighbourhood:

```ts
/** The paths a shorthand `filter[path]=...` may name: those granting `equals` or `in`. */
export type ShorthandPathOf<P> = {
  [F in keyof FilterableOf<P> & string]: [Extract<OperatorsOf<P, F>, 'equals' | 'in'>] extends [never] ? never : F;
}[keyof FilterableOf<P> & string];

/** What a shorthand key carries: one wire value, or a comma list of them where `in` is granted. */
export type ShorthandValueOf<P, F extends keyof FilterableOf<P>> =
  'in' extends OperatorsOf<P, F> ? WireValueOf<P, F> | `${WireValueOf<P, F>},${string}` : WireValueOf<P, F>;
```

In `query-schema.ts`, replace the filter mapped type in `CollectionQueryInput` with
`{ [F in ShorthandPathOf<P> as \`filter[${F}]\`]?: ShorthandValueOf<P, F> }`. Then replace the shorthand loop:

```ts
for (const [path, declared] of filterable) {
  const listed = declared.operators.includes('in');
  if (!listed && !declared.operators.includes('equals')) continue;
  const value = declared.type === undefined ? { type: 'string' } : documentedAs(declared.type);
  shape[`filter[${path}]`] = listed
    ? param(`\`${path}\` equals this value, or is one of a comma-separated list.`).meta({
        param: { style: 'form', explode: false },
        type: 'array',
        items: value,
      })
    : param(`\`${path}\` equals this value.`).meta(value);
}
```

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message: `feat(query): declare the shorthand key of a name granting in`.

### Task 13: The renderer writes a comma list, and never a literal comma, in the shorthand (Q4, renderer)

**Files:**

- Modify: `packages/query/src/render-query.ts:30-72,99-110`
- Test: `packages/query/src/render-query.spec.ts`

- [ ] **Step 1: Write the failing tests**

```ts
describe('the shorthand the renderer writes', () => {
  it('writes a root in of two comma-free items as a comma list', () => {
    expect(renderQueryParams({ filter: [{ field: 'status', operator: 'in', value: ['open', 'closed'] }] })).toEqual({
      'filter[status]': 'open,closed',
    });
  });

  it('writes a root in of one item in the long form, since one shorthand value reads as equals', () => {
    expect(renderQueryParams({ filter: [{ field: 'status', operator: 'in', value: ['open'] }] })).toHaveProperty(
      'filter[f0][condition][operator]',
      'in',
    );
  });

  it('writes an equals whose value holds a comma in the long form', () => {
    expect(renderQueryParams({ filter: [{ field: 'name', operator: 'equals', value: 'a,b' }] })).toEqual({
      'filter[f0][condition][path]': 'name',
      'filter[f0][condition][operator]': 'equals',
      'filter[f0][condition][value]': 'a,b',
    });
  });

  it('writes an in whose item holds a comma in the long form', () => {
    expect(renderQueryParams({ filter: [{ field: 'name', operator: 'in', value: ['a,b', 'c'] }] })).toHaveProperty(
      'filter[f0][condition][value][0]',
      'a,b',
    );
  });

  it('gives each name one shorthand key, and every later root condition on it the long form', () => {
    const rendered = renderQueryParams({
      filter: [
        { field: 'status', operator: 'in', value: ['open', 'closed'] },
        { field: 'status', operator: 'equals', value: 'open' },
      ],
    });
    expect(rendered['filter[status]']).toBe('open,closed');
    expect(rendered['filter[f0][condition][operator]']).toBe('equals');
  });

  it('parses back to the query it rendered', () => {
    const filter = [{ field: 'status', operator: 'in', value: ['open', 'closed'] }] as const;
    const permits = { filterable: { status: { operators: ['equals', 'in'] } } } as const;
    expect(parseCollectionQuery(renderQueryParams({ filter }), permits).filter).toEqual(filter);
  });
});
```

Import `renderQueryParams` from `./render-query.js` and `parseCollectionQuery` from `./query-parser.js`.

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement.** In `renderNodes`, replace the shorthand block:

```ts
if (!isGroup(node) && parent === undefined && !shorthanded.has(`filter[${(node as RenderableCondition).field}]`)) {
  const condition = node as RenderableCondition;
  const key = `filter[${condition.field}]`;
  const shorthand = shorthandValue(condition);
  if (shorthand !== undefined) {
    into[key] = shorthand;
    shorthanded.add(key);
    continue;
  }
}
```

Add above `renderNodes`:

```ts
/** A value the shorthand can carry: text, a number or a boolean holding no comma, since a comma splits a list. */
const commaFree = (value: unknown): boolean =>
  value !== null && typeof value !== 'object' && value !== undefined && !String(value).includes(',');

/**
 * The shorthand text for a root condition, or `undefined` where only the long form says it: an `equals` on one
 * comma-free value, or an `in` of two or more comma-free items. One `in` item stays long, because one shorthand value
 * reads back as `equals`.
 */
function shorthandValue(condition: RenderableCondition): string | undefined {
  if (condition.operator === 'equals' && commaFree(condition.value)) return String(condition.value);
  if (
    condition.operator === 'in' &&
    Array.isArray(condition.value) &&
    condition.value.length > 1 &&
    condition.value.every(commaFree)
  ) {
    return condition.value.map(String).join(',');
  }
  return undefined;
}
```

Update the comments at the old block and on `renderCollectionQuery` (`render-query.ts:99-104`) to state the three
shorthand cases.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message: `feat(query): render an in as the shorthand comma list`.

### Task 14: Pagination links repeat the request, and page arithmetic stays inside the collection (Q5, Q6, R8)

**Files:**

- Modify: `packages/query/src/collection-links.ts`, `packages/query/README.md:41-48`
- Test: `packages/query/src/collection-links.spec.ts`

**Interfaces:**

- Produces:
  `collectionLinks(path: string, received: Readonly<Record<string, string | undefined>>, page: Pagination, total: number): CollectionLinks`.
  `received` is the query the client sent (`c.req.query()`), and `page` is the guarded `{ offset, limit }` the finder
  used. `pageOffsets` keeps its signature.

- [ ] **Step 1: Rewrite the `collectionLinks` describe block** of the spec (its old cases pass a query object, which
      the new signature replaces), and add to `pageOffsets`:

```ts
it('clamps prev to the last page from an offset past the end', () => {
  expect(pageOffsets(40, 10, 25).prev).toBe(20);
});
```

```ts
describe('collectionLinks', () => {
  const u = (query: string): string => `/v1/classes?${query.replaceAll('[', '%5B').replaceAll(']', '%5D')}`;

  it('repeats the request as sent, with only the offset changed', () => {
    const received = {
      'filter[name]': 'a',
      'fields[classes]': 'name,roster',
      'page[offset]': '3',
      'page[limit]': '3',
      include: '',
    };
    expect(collectionLinks('/v1/classes', received, { offset: 3, limit: 3 }, 7)).toEqual({
      self: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=3&page[limit]=3&include='),
      first: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=0&page[limit]=3&include='),
      prev: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=0&page[limit]=3&include='),
      next: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=6&page[limit]=3&include='),
      last: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=6&page[limit]=3&include='),
    });
  });

  it('writes no page[limit] where the request carried none, and walks by the limit used', () => {
    const links = collectionLinks('/v1/classes', {}, { offset: 0, limit: 20 }, 45);
    expect(links.self).toBe('/v1/classes');
    expect(links.next).toBe(u('page[offset]=20'));
    expect(links.last).toBe(u('page[offset]=40'));
  });

  it('writes the limit as received while walking by the clamped one', () => {
    const links = collectionLinks('/v1/classes', { 'page[limit]': '500' }, { offset: 0, limit: 100 }, 250);
    expect(links.next).toBe(u('page[limit]=500&page[offset]=100'));
  });

  it('writes no page[limit]=0 into self for an empty collection', () => {
    expect(collectionLinks('/v1/classes', {}, { offset: 0, limit: 20 }, 0).self).toBe('/v1/classes');
  });

  it('keeps a computed field name the guard dropped, because the client sent it', () => {
    const links = collectionLinks('/v1/classes', { 'fields[classes]': 'name,rosterSize' }, { offset: 0, limit: 1 }, 2);
    expect(links.next).toContain('rosterSize');
  });
});
```

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement**

`pageOffsets`: the `prev` line becomes
`prev: offset > 0 ? Math.max(0, Math.min(offset - limit, last)) : null,`. Compute `last` first:

```ts
export function pageOffsets(offset: number, limit: number, total: number): PageOffsets {
  if (limit <= 0) return { first: 0, prev: null, next: null, last: 0 };
  const last = total <= 0 ? 0 : Math.floor((total - 1) / limit) * limit;
  return {
    first: 0,
    prev: offset > 0 ? Math.max(0, Math.min(offset - limit, last)) : null,
    next: offset + limit < total ? offset + limit : null,
    last,
  };
}
```

`collectionLinks`:

```ts
/**
 * The five pagination links for one page, each the request the client sent with only `page[offset]` changed.
 *
 * Every other parameter is copied as received and in the order received, so a link asks the same question the page
 * answered: a computed field the guard dropped and an empty `include` both stay. `page[limit]` is written as received,
 * or left out where the request had none, while `page` holds the limit the read used, clamp included, so the offsets
 * step by the page actually served. `path` carries no query string of its own.
 */
export function collectionLinks(
  path: string,
  received: Readonly<Record<string, string | undefined>>,
  page: Pagination,
  total: number,
): CollectionLinks {
  const sent = Object.entries(received).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const hadOffset = sent.some(([name]) => name === 'page[offset]');
  const at = (offset: number): string => {
    const params = new URLSearchParams();
    for (const [name, value] of sent) params.append(name, name === 'page[offset]' ? String(offset) : value);
    if (!hadOffset && offset !== 0) params.append('page[offset]', String(offset));
    const rendered = params.toString();
    return rendered === '' ? path : `${path}?${rendered}`;
  };
  const { first, prev, next, last } = pageOffsets(page.offset, page.limit, total);
  return {
    self: at(page.offset),
    first: at(first),
    prev: prev === null ? null : at(prev),
    next: next === null ? null : at(next),
    last: at(last),
  };
}
```

Import `Pagination` from `./collection-query.js`, and drop the `renderQueryParams` import. If nothing else in the
package imports `renderQueryParams`, keep it anyway: Task 13's spec does.

In `README.md`, change the example to
`collectionLinks(c.req.path, c.req.query(), { offset: query.offset, limit: query.limit }, total)`, and change the
sentence before it to say the links repeat the request as sent.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message: `fix(query)!: build pagination links from the request as sent`, trailer
      `BREAKING CHANGE: collectionLinks takes the received query parameters and the page used, instead of a query object.`

### Task 15: A relationship filter is declared from the resource, and every filter comes from permitsFor (H1)

**Files:**

- Modify: `packages/query/src/permits-for.ts`, `packages/query/src/query-permits.ts`,
  `packages/query/src/query-schema.ts:106-117`
- Test: `packages/query/src/permits-for.spec.ts`, `packages/query/src/permits-for.types.spec.ts`,
  `packages/query/src/query-schema.types.spec.ts`, plus every spec in `packages/query/src` that passes a hand-written
  `filterable` to `collectionQuerySchema` or `collectionQuery`

**Interfaces:**

- Produces:
  - `DeclaredFilter<Op>`, which is `FilterableField<Op>` carrying a type-only brand, exported from `query-permits.ts`.
  - `permitsFor(schema, options?: { relationships?: Rel })`, returning an object with `filter`, `sort` and
    `relationship<const N extends keyof Rel & string, const Op extends 'equals' | 'in'>(name: N, operators: readonly Op[]): { [K in N]: DeclaredFilter<Op> & { type: ZodType<string, string> } }`.
  - `collectionQuerySchema`'s `P` requires every `filterable` value to be a `DeclaredFilter`.
  - `guardCollectionQuery` and `parseCollectionQuery` are unchanged.

- [ ] **Step 1: Write the failing tests**

In `permits-for.spec.ts`:

```ts
describe('a relationship filter', () => {
  const relationships = { region: {}, tags: {} };
  const p = permitsFor(placeAttributes, { relationships });

  it('reads an id as text, under the operators it grants', () => {
    const entry = p.relationship('region', ['equals', 'in']).region;
    expect(entry.operators).toEqual(['equals', 'in']);
    expect(entry.type.parse('region_1')).toBe('region_1');
  });

  it('throws at declaration on a name the resource does not relate', () => {
    expect(() => (p.relationship as (name: string, ops: readonly string[]) => unknown)('owner', ['equals'])).toThrow(
      'owner',
    );
  });
});
```

In `permits-for.types.spec.ts`:

```ts
const q = permitsFor(placeAttributes, { relationships: { region: {} } });
// @ts-expect-error a relationship filter grants equals and in only
q.relationship('region', ['gt']);
// @ts-expect-error only a declared relationship can be filtered
q.relationship('owner', ['equals']);
// Import collectionQuerySchema from './query-schema.js' for this case.
// @ts-expect-error a hand-written filterable is not a declared one
collectionQuerySchema({ filterable: { 'ratePlans.refundable': { operators: ['equals'] } } });
```

- [ ] **Step 2: Run and watch them fail** (vitest, then the typecheck target).

- [ ] **Step 3: Implement**

In `query-permits.ts`:

```ts
declare const declaredBy: unique symbol;

/**
 * A filterable entry `permitsFor` answered. The brand is a type only: a hand-typed entry lacks it, which is what keeps
 * a name the document never publishes (`'ratePlans.refundable'`) out of a schema.
 */
export type DeclaredFilter<Op extends string = string> = FilterableField<Op> & { readonly [declaredBy]: 'permitsFor' };
```

In `permits-for.ts`:

- `PathFilter` maps to `DeclaredFilter<Op> & { type: ... }`.
- Add the options generic, `export function permitsFor<S extends ZodObject, const Rel extends Readonly<Record<string, unknown>> = Record<never, never>>(schema: S, options: { relationships?: Rel } = {}): AttributePermits<z.output<S>, Rel>`,
  and add to `AttributePermits<T, Rel>`:

```ts
/** One relationship filterable by the id of what it points at, which is the only field a relationship filter reads. */
relationship<const N extends keyof Rel & string, const Op extends 'equals' | 'in'>(
  name: N,
  operators: readonly Op[],
): { [K in N]: DeclaredFilter<Op> & { type: ZodType<string, string> } };
```

and its body:

```ts
relationship<const N extends keyof Rel & string, const Op extends 'equals' | 'in'>(name: N, operators: readonly Op[]) {
  if (!Object.hasOwn(options.relationships ?? {}, name)) {
    throw new Error(`"${name}" names no relationship of the resource.`);
  }
  return { [name]: { operators, type: z.string() } } as { [K in N]: DeclaredFilter<Op> & { type: ZodType<string, string> } };
},
```

Update the `permitsFor` doc comment: it declares relationship filters too, off the resource's own `relationships`
map (`permitsFor(resource.attributes, { relationships: resource.relationships })`).

- In `query-schema.ts`, add `& { readonly filterable?: Readonly<Record<string, DeclaredFilter | undefined>> }` to both
  overloads' `P` constraint.

Then run the type check and move every hand-written `filterable` literal it rejects to `permitsFor`, declaring a zod
object for its attributes where the spec has none. A literal passed only to `guardCollectionQuery` or
`parseCollectionQuery` stays as it is, since those accept the wide permit list.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message:
      `feat(query)!: declare relationship and schema filters via permitsFor`,
      trailer
      `BREAKING CHANGE: collectionQuerySchema no longer compiles over a hand-written filterable; declare it with permitsFor(...).filter or .relationship.`

## Package `jsonapi`

### Task 16: A media type is parsed with its weight and its extensions (S1)

**Files:**

- Modify: `packages/jsonapi/src/lib/negotiation/media-type.ts`
- Test: `packages/jsonapi/src/lib/negotiation/media-type.spec.ts` (create)

**Interfaces:**

- Produces: `parseMediaType(value: string): ParsedMediaType`, where
  `ParsedMediaType = { type: string; params: Map<string, string>; weight: number }`. Parameters stop at `q`, which
  becomes `weight` (default 1). `ext` and `profile` values are unquoted. `isJsonApiWithDisallowedParams` keeps its name
  and reads `params.keys()`. Also produces `extensionsOf(parsed): string[]`, the space-separated URIs of `ext`.

- [ ] **Step 1: Write the failing test** `media-type.spec.ts`:

```ts
import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { extensionsOf, isJsonApiWithDisallowedParams, parseMediaType } from './media-type.js';

describe('parseMediaType', () => {
  it('reads q as the weight, not as a media type parameter', () => {
    const parsed = parseMediaType(`${JSON_API_MEDIA_TYPE};q=0.9`);
    expect(parsed.weight).toBe(0.9);
    expect(isJsonApiWithDisallowedParams(parsed)).toBe(false);
  });

  it('stops parameters at q, as RFC 9110 12.4.2 does', () => {
    expect([...parseMediaType(`${JSON_API_MEDIA_TYPE}; ext="a"; q=0.5; x=1`).params.keys()]).toEqual(['ext']);
  });

  it('weighs a member without q at 1', () => {
    expect(parseMediaType(JSON_API_MEDIA_TYPE).weight).toBe(1);
  });

  it('reads the extension URIs of ext', () => {
    expect(extensionsOf(parseMediaType(`${JSON_API_MEDIA_TYPE}; ext="https://a.test/e https://b.test/e"`))).toEqual([
      'https://a.test/e',
      'https://b.test/e',
    ]);
  });
});
```

- [ ] **Step 2: Run and watch it fail.** `pnpm --dir packages/jsonapi exec vitest run src/lib/negotiation`

- [ ] **Step 3: Implement** `media-type.ts`:

```ts
/** A parsed media type: its base type (lower-cased), its parameters up to the weight, and the weight. */
export interface ParsedMediaType {
  type: string;
  params: Map<string, string>;
  /** The `q` weight, 1 where none is given. It is not a parameter of the media type (RFC 9110 12.4.2). */
  weight: number;
}

const unquote = (value: string): string => (value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value);

/** Parses one media type or Accept member into its type, the parameters before `q`, and its weight. */
export function parseMediaType(value: string): ParsedMediaType {
  const [rawType, ...rest] = value.split(';');
  const params = new Map<string, string>();
  let weight = 1;
  for (const part of rest) {
    const [rawName = '', ...rawValue] = part.split('=');
    const name = rawName.trim().toLowerCase();
    if (name === '') continue;
    const text = unquote(rawValue.join('=').trim());
    if (name === 'q') {
      weight = Number(text);
      break;
    }
    params.set(name, text);
  }
  return { type: (rawType ?? '').trim().toLowerCase(), params, weight: Number.isNaN(weight) ? 0 : weight };
}

/** The extension URIs an `ext` parameter names, which is a space-separated list. */
export function extensionsOf(parsed: ParsedMediaType): string[] {
  return (parsed.params.get('ext') ?? '').split(' ').filter(Boolean);
}

/** True if the media type is JSON:API but carries a parameter other than `ext`/`profile`. */
export function isJsonApiWithDisallowedParams(parsed: ParsedMediaType): boolean {
  return parsed.type === JSON_API_MEDIA_TYPE && [...parsed.params.keys()].some((param) => !ALLOWED_PARAMS.has(param));
}
```

- [ ] **Step 4: Run the package**, vitest plus `pnpm nx run @zeroxsolutions/jsonapi:typecheck`. `negotiate.ts`
      compiles unchanged.

- [ ] **Step 5: Commit.** Message: `fix(jsonapi): read q as a weight when parsing a media type`.

### Task 17: Negotiation answers extensions, wildcards and Content-Type as the standard does (S1, S2, S6, S8)

**Files:**

- Modify: `packages/jsonapi/src/lib/negotiation/negotiate.ts`
- Test: `packages/jsonapi/src/lib/negotiation/negotiate.spec.ts`

**Interfaces:**

- Produces:
  `negotiateJsonApi(contentType: string | undefined, accept: string | undefined, namespace: string, supportedExtensions: ReadonlySet<string> = new Set()): JsonApiError | null`.
  `contentType === ''` means a body with no Content-Type, which is a 415.

- [ ] **Step 1: Write the failing tests** as one table in `negotiate.spec.ts`:

```ts
const J = JSON_API_MEDIA_TYPE;
const EXT = 'https://example.com/ext/atomic';

describe('negotiateJsonApi as the standard states it', () => {
  it.each([
    // [contentType, accept, supported extensions, expected status or null]
    [undefined, `${J};q=0.9`, [], null],
    [undefined, `${J};q=0`, [], 406],
    [undefined, `${J};q=0, */*`, [], 406],
    [undefined, `${J}; charset=utf-8, */*`, [], 406],
    [undefined, '*/*', [], null],
    [undefined, `${J}; ext="${EXT}"`, [], 406],
    [undefined, `${J}; ext="${EXT}", ${J}`, [], null],
    [undefined, `${J}; ext="${EXT}"`, [EXT], null],
    [`${J}; ext="${EXT}"`, undefined, [], 415],
    [`${J}; ext="${EXT}"`, undefined, [EXT], null],
    ['*/*', undefined, [], 415],
    ['application/*', undefined, [], 415],
    ['', undefined, [], 415],
    [`${J}; profile="https://example.com/p"`, undefined, [], null],
  ] as const)('Content-Type %p, Accept %p, extensions %p: %p', (contentType, accept, supported, expected) => {
    const error = negotiateJsonApi(contentType, accept, 'test', new Set(supported));
    expect(error?.status ?? null).toBe(expected);
  });
});
```

Delete the old case `passes an Accept naming a wildcard range` only if it now contradicts the table. It does not:
`*/*` alone still passes.

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement** `negotiate.ts`:

```ts
const WILDCARD_RANGES: ReadonlySet<string> = new Set(['application/*', '*/*']);

/** A JSON:API instance this surface can answer: weighted above zero, no parameter but ext/profile, every ext supported. */
function isServable(parsed: ParsedMediaType, supported: ReadonlySet<string>): boolean {
  return (
    parsed.type === JSON_API_MEDIA_TYPE &&
    parsed.weight > 0 &&
    !isJsonApiWithDisallowedParams(parsed) &&
    extensionsOf(parsed).every((uri) => supported.has(uri))
  );
}

/**
 * Whether an Accept header names something this surface answers in. Where it names the JSON:API media type at all,
 * only those instances decide: the standard answers 406 when every one is modified, and a wildcard beside them does not
 * change that. Otherwise a wildcard weighted above zero is enough.
 */
function isAcceptable(accept: string, supported: ReadonlySet<string>): boolean {
  const members = accept.split(',').map(parseMediaType);
  const jsonApi = members.filter((member) => member.type === JSON_API_MEDIA_TYPE);
  if (jsonApi.length > 0) return jsonApi.some((member) => isServable(member, supported));
  return members.some((member) => WILDCARD_RANGES.has(member.type) && member.weight > 0);
}
```

In `negotiateJsonApi`, add the `supportedExtensions` parameter, test the body's type with
`!isServable(parseMediaType(contentType), supportedExtensions)`, and test Accept with
`!isAcceptable(accept, supportedExtensions)`. An empty `contentType` parses to type `''` and is not servable. Rewrite
the doc comment: a body needs exactly the JSON:API type with only `ext` and `profile`, an empty Content-Type means a
body sent without one, an extension outside the supported set is a 415 or 406, and a `q` of 0 refuses that member.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message:
      `fix(jsonapi)!: negotiate ext, q, wildcards and content-type per spec`, trailer
      `BREAKING CHANGE: a Content-Type wildcard or a missing Content-Type is 415; an unsupported ext is 415 or 406; a wildcard no longer hides modified JSON:API Accept members; q=0 refuses a member.`

## Package `db`

### Task 18: A relationship filter resolves against its foreign-key column (H1, db half)

**Files:**

- Modify: `packages/db/src/utils/filter.ts` (after `FilterResolvers`, around line 157)
- Test: `packages/db/src/utils/filter.spec.ts`

**Interfaces:**

- Produces: `columnResolver(column: Column): FilterResolver`, exported through `utils/index.ts` (already a star
  export).

- [ ] **Step 1: Write the failing test**, following the file's existing table fixture (use its table and a text
      column standing in for a foreign key):

```ts
describe('columnResolver', () => {
  const resolve = columnResolver(things.ownerId);

  it('answers equals on the column', () => {
    expect(resolve({ field: 'owner', operator: 'equals', value: 'u1' })).toEqual(eq(things.ownerId, 'u1'));
  });

  it('answers in on the column, and no condition for an empty list', () => {
    expect(resolve({ field: 'owner', operator: 'in', value: ['u1', 'u2'] })).toEqual(
      inArray(things.ownerId, ['u1', 'u2']),
    );
    expect(resolve({ field: 'owner', operator: 'in', value: [] })).toBeUndefined();
  });

  it('throws on any other operator, which no relationship filter grants', () => {
    expect(() => resolve({ field: 'owner', operator: 'gt', value: 'u1' })).toThrow('gt');
  });
});
```

If the fixture table has no foreign-key-like column, use any text column. Where comparing `SQL` objects with
`toEqual` is unreliable, compare them through the file's existing to-SQL helper instead.

- [ ] **Step 2: Run and watch it fail.** `pnpm --dir packages/db exec vitest run src/utils/filter.spec.ts`

- [ ] **Step 3: Implement** in `filter.ts`:

```ts
/**
 * The resolver for a relationship filter: the relationship's name is no column, and the id it compares is held in its
 * foreign-key column. `{ region: columnResolver(places.regionId) }` declares one.
 *
 * @throws Error on an operator other than `equals` and `in`, the only two a relationship filter grants
 */
export function columnResolver(column: Column): FilterResolver {
  return (leaf) => {
    if (leaf.operator === 'equals') return eq(column, leaf.value);
    if (leaf.operator === 'in') return leaf.value.length > 0 ? inArray(column, leaf.value) : undefined;
    throw new Error(`A relationship filter answers equals and in, not "${leaf.operator}".`);
  };
}
```

- [ ] **Step 4: Run the package**, vitest plus `pnpm nx run @zeroxsolutions/db:typecheck`. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `feat(db): resolve a relationship filter against its foreign-key column`.

## Package `server`

### Task 19: A refused query answers 400 with `source.parameter` from the library (S3, server half)

**Files:**

- Modify: `packages/server/package.json` (dependencies), `packages/server/src/error-handler.ts:30-31,67-90`
- Test: `packages/server/src/error-handler.spec.ts`

- [ ] **Step 1: Add the dependency.** Add `"@zeroxsolutions/query": "workspace:*"` to `dependencies` in
      `packages/server/package.json`, then run `pnpm install` and `pnpm nx sync`. The sync writes the project reference
      into `packages/server/tsconfig.lib.json`.

- [ ] **Step 2: Write the failing tests**

```ts
it('answers a refused query 400, naming the parameter, before resolve sees it', () => {
  const resolve = vi.fn(() => ({ status: 500, errors: [{ code: 'mapped' }] }));
  const handler = createErrorHandler({
    namespace: 'test',
    category: CATEGORY,
    authenticationChallenge: 'Bearer',
    resolve,
  });
  const { c, calls } = fakeContext();

  void handler(new QueryNotPermitted('filter[secret]', 'Filtering by "secret" is not supported.'), c);

  expect(resolve).not.toHaveBeenCalled();
  expect(calls[0].status).toBe(400);
  expect(JSON.parse(calls[0].data).errors[0]).toEqual({
    status: '400',
    code: 'test.query_not_permitted',
    title: 'Bad Request',
    detail: 'Filtering by "secret" is not supported.',
    source: { parameter: 'filter[secret]' },
  });
});
```

`authenticationChallenge` becomes required in Task 20. Add it to every `createErrorHandler` call in this spec now, so
the file needs editing once. Import `QueryNotPermitted` from `@zeroxsolutions/query`.

- [ ] **Step 3: Run and watch it fail.** `pnpm --dir packages/server exec vitest run src/error-handler.spec.ts`

- [ ] **Step 4: Implement.** Add `'query'` to `ClaimingStep`, and put this step first in `claimError`:

```ts
if (err instanceof QueryNotPermitted) {
  const error = {
    status: '400',
    code: `${options.namespace}.query_not_permitted`,
    title: BASE_ERROR_CODES.BAD_REQUEST.title,
    detail: err.message,
    source: { parameter: err.parameter },
  };
  return { claimedBy: 'query', resolved: { status: 400, errors: [error] } };
}
```

Update the dispatch comments (`error-handler.ts:67-68,93-95`) to name the refused query as the first step.

- [ ] **Step 5: Run the package**, vitest plus `pnpm nx run @zeroxsolutions/server:typecheck`. The typecheck fails on
      `authenticationChallenge` until Task 20 lands, so hold the commit and go straight to Task 20. The two tasks commit
      separately once Task 20 is green.

- [ ] **Step 6: Commit.** Paths: `package.json`, `tsconfig.lib.json`, `pnpm-lock.yaml`, `error-handler.ts` and the
      spec. `pnpm-lock.yaml` sits outside the package but only records this dependency. Message:
      `feat(server)!: answer a refused query as 400 with its parameter`, trailer
      `BREAKING CHANGE: QueryNotPermitted is answered by the library before resolve, as <namespace>.query_not_permitted.`

### Task 20: A 401 names its challenge, and a thrown response keeps its headers (S5)

**Files:**

- Modify: `packages/server/src/error-handler.ts:33-39,53-65,74-76,88-89,129-132`
- Test: `packages/server/src/error-handler.spec.ts`

**Interfaces:**

- Produces: `ErrorHandlerOptions.authenticationChallenge: string` (required). `ClaimedError` gains
  `headers?: Record<string, string>`.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the challenge on a 401', () => {
  const handler = createErrorHandler({
    namespace: 'test',
    category: CATEGORY,
    authenticationChallenge: 'Bearer realm="api"',
  });
  const { c, calls } = fakeContext();
  void handler(new Unauthenticated(), c);
  expect(calls[0].headers['WWW-Authenticate']).toBe('Bearer realm="api"');
});

it('keeps the headers of an HTTPException carrying a response', () => {
  const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
  const { c, calls } = fakeContext();
  const res = new Response(null, { status: 429, headers: { 'Retry-After': '30' } });
  void handler(new HTTPException(429, { res }), c);
  expect(calls[0].headers['Retry-After']).toBe('30');
  expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
});
```

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement**

- Add to `ErrorHandlerOptions`:

```ts
/**
 * The challenge every 401 names in `WWW-Authenticate`, for example `Bearer`. Required: RFC 9110 makes a 401 without
 * one a malformed answer, and a client then cannot tell which scheme to retry with.
 */
authenticationChallenge: string;
```

- The `Unauthenticated` step returns `headers: { 'WWW-Authenticate': options.authenticationChallenge }`.
- The status step, for an `HTTPException` whose `res` is set, returns its headers without `content-type` and
  `content-length`:

```ts
const kept =
  err instanceof HTTPException && err.res
    ? Object.fromEntries([...err.res.headers].filter(([name]) => name !== 'content-type' && name !== 'content-length'))
    : undefined;
```

- The render passes `{ ...headers, 'Content-Type': JSON_API_MEDIA_TYPE }` to `c.body`.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS. Task 19's case now passes too.

- [ ] **Step 5: Commit Task 19**, then this task. Paths for this one: `error-handler.ts` and the spec, whose Task 19
      hunk is already committed. Message: `feat(server)!: challenge a 401 and keep a thrown response's headers`,
      trailer `BREAKING CHANGE: createErrorHandler requires authenticationChallenge.`

### Task 21: Only a JSON:API body is labelled JSON:API, a body without Content-Type is 415, and an unmatched route answers an error document (S4, S8)

**Files:**

- Create: `packages/server/src/not-found.ts`
- Modify: `packages/server/src/content-negotiation.ts:19-27`, `packages/server/src/error-handler.ts` (export
  `errorObjectByStatus`), `packages/server/src/index.ts`
- Test: `packages/server/src/content-negotiation.spec.ts`, `packages/server/src/not-found.spec.ts` (create)

**Interfaces:**

- Produces:
  - `jsonApiNotFound(options: SurfaceVocabulary): NotFoundHandler`. It takes the vocabulary object every handler in
    this package takes.
  - `jsonApiContentNegotiation(options: SurfaceVocabulary & { supportedExtensions?: readonly string[] })`.

- [ ] **Step 1: Write the failing tests**

In `content-negotiation.spec.ts`, extend `appWithNegotiation` with `app.get('/text', (c) => c.text('hi'))`,
`app.delete('/', (c) => c.body(null, 204))` and
`app.post('/created', (c) => c.json(...createdResponse({ data: { type: 't', id: '1' } }, '/t/1')))`. Then:

```ts
it('keeps a text body its own Content-Type', async () => {
  const res = await appWithNegotiation().request('/text');
  expect(res.headers.get('Content-Type')).toContain('text/plain');
});

it('labels no 204', async () => {
  const res = await appWithNegotiation().request('/', { method: 'DELETE' });
  expect(res.headers.get('Content-Type')).toBeNull();
});

it('relabels the application/json that c.json writes', async () => {
  const res = await appWithNegotiation().request('/', { headers: { Accept: JSON_API_MEDIA_TYPE } });
  expect(res.headers.get('Content-Type')).toBe(JSON_API_MEDIA_TYPE);
});

it('answers 415 to a body sent with no Content-Type', async () => {
  const res = await appWithNegotiation().request(
    new Request('http://negotiation.test/', { method: 'POST', body: '{}' }),
  );
  expect(res.status).toBe(415);
});

it('answers a created resource 201 with its Location', async () => {
  const res = await appWithNegotiation().request('/created', {
    method: 'POST',
    body: '{}',
    headers: { 'Content-Type': JSON_API_MEDIA_TYPE },
  });
  expect(res.status).toBe(201);
  expect(res.headers.get('Location')).toBe('/t/1');
});
```

A `Request` built from a string body gets `text/plain;charset=UTF-8` from the platform. Before relying on the 415 case,
read `res.status` in a first run to confirm the request really arrives without a Content-Type. If the platform added
one, build the request with `new Request(url, { method: 'POST', body: new Uint8Array([123, 125]) })`, which gets none.

`not-found.spec.ts`:

```ts
import { Hono } from 'hono';
import { jsonApiNotFound } from './not-found.js';

it('answers an unmatched route with a 404 error document', async () => {
  const app = new Hono();
  app.notFound(jsonApiNotFound({ namespace: 'test' }));
  const res = await app.request('/nowhere');
  expect(res.status).toBe(404);
  expect(res.headers.get('Content-Type')).toBe('application/vnd.api+json');
  expect((await res.json()).errors[0]).toMatchObject({ status: '404', code: 'test.not_found', title: 'Not Found' });
});
```

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement**

`content-negotiation.ts`:

```ts
export function jsonApiContentNegotiation(
  options: SurfaceVocabulary & { supportedExtensions?: readonly string[] },
): MiddlewareHandler {
  const supported = new Set(options.supportedExtensions ?? []);
  return async (c, next) => {
    // A body sent without a Content-Type is judged as an empty one, which the negotiator refuses.
    const contentType = c.req.raw.body === null ? undefined : (c.req.header('Content-Type') ?? '');
    const error = negotiateJsonApi(contentType, c.req.header('Accept'), options.namespace, supported);
    if (error) throw error;
    await next();
    // `c.json` writes application/json, which is how a document leaves a handler; any other type is not a document.
    const current = c.res.headers.get('Content-Type');
    const unlabelled = current === null || current.split(';')[0]?.trim().toLowerCase() === 'application/json';
    if (c.res.body !== null && unlabelled) c.header('Content-Type', JSON_API_MEDIA_TYPE);
  };
}
```

Update its doc comment: what it labels, and that a body without a Content-Type is refused.

`not-found.ts`:

```ts
import { JSON_API_MEDIA_TYPE, toErrorDocument } from '@zeroxsolutions/response';
import type { NotFoundHandler } from 'hono';
import { errorObjectByStatus } from './error-handler.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/** The `notFound` handler a JSON:API surface installs, so a route nobody declared answers an error document. */
export function jsonApiNotFound(options: SurfaceVocabulary): NotFoundHandler {
  return (c) =>
    c.body(JSON.stringify(toErrorDocument(errorObjectByStatus(new Error('Not Found'), 404, options.namespace))), 404, {
      'Content-Type': JSON_API_MEDIA_TYPE,
    });
}
```

Export `errorObjectByStatus` from `error-handler.ts` (not from the index), and add
`export { jsonApiNotFound } from './not-found.js';` to `index.ts`.

- [ ] **Step 4: Run the package, both targets.** Expected: PASS.

- [ ] **Step 5: Commit.** Message:
      `fix(server)!: label only json:api bodies and answer unmatched routes`, trailer
      `BREAKING CHANGE: a body with no Content-Type is 415, and a response of another media type keeps its own header.`

### Task 22: An error source points at something that exists, and an unknown query key is its own 400 (S7, S9)

**Files:**

- Modify: `packages/server/src/validation-hook.ts`
- Test: `packages/server/src/validation-hook.spec.ts`

- [ ] **Step 1: Write the failing tests**, using the file's `createClassRoute` app (`page` is a plain `z.object`
      query). Add a strict route beside it:

```ts
const strictQueryRoute = createRoute({
  method: 'get',
  path: '/strict',
  request: { query: z.strictObject({ page: z.string().optional() }) },
  responses: { 200: { description: 'OK', content: { 'application/json': { schema: z.object({}) } } } },
});
```

```ts
it('points a missing member at its parent object, which exists', async () => {
  const res = await post({ gradeLevel: 3 }); // the file's helper posting to createClassRoute; `name` is missing
  expect((await res.json()).errors[0].source).toEqual({ pointer: '' });
});

it('points a missing nested member at the deepest object sent', async () => {
  // A body route whose schema is z.object({ data: z.object({ attributes: z.object({ title: z.string() }) }) }),
  // posted { data: { attributes: {} } }.
  expect(source).toEqual({ pointer: '/data/attributes' });
});

it('points a whole-body refinement at the document, not at /json', async () => {
  const res = await postWindow({ start: 'b', end: 'a' });
  expect((await res.json()).errors[0].source).toEqual({ pointer: '' });
});

it('answers each unknown query key as its own 400 naming it', async () => {
  const res = await app.request('/strict?page=1&secret=x&other=y');
  expect(res.status).toBe(400);
  expect((await res.json()).errors.map((e: { source: unknown }) => e.source)).toEqual([
    { parameter: 'secret' },
    { parameter: 'other' },
  ]);
});
```

Declare the nested-body route next to `bookWindowRoute`, mount both on the spec's app, and write the second case in
full with them.

- [ ] **Step 2: Run and watch them fail.**

- [ ] **Step 3: Implement** in `validation-hook.ts`:

```ts
/** The deepest prefix of `path` that exists in what the client sent, which is where a pointer may point. */
function existingPrefix(data: unknown, path: readonly PropertyKey[]): PropertyKey[] {
  const found: PropertyKey[] = [];
  let current: unknown = data;
  for (const segment of path) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, segment)) break;
    current = (current as Record<PropertyKey, unknown>)[segment];
    found.push(segment);
  }
  return found;
}

/** A JSON Pointer to a path, `""` for the whole document (RFC 6901 escapes `~` and `/`). */
const pointerTo = (path: readonly PropertyKey[]): string =>
  path.map((segment) => `/${String(segment).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
```

In the hook, read `result.data` (what `@hono/zod-validator` 0.9.0 passes as the value it validated), and map issues:

```ts
const errors: ErrorObject[] = result.error.issues.flatMap((issue) => {
  const base = { status: String(status), code, title, detail: issue.message };
  if (target === 'query' && issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({
      ...base,
      detail: `The query parameter "${key}" cannot be processed.`,
      source: { parameter: key },
    }));
  }
  if (body) return [{ ...base, source: { pointer: pointerTo(existingPrefix(result.data, issue.path)) } }];
  const path = issue.path.map(String).join('.');
  if (path === '') return [base];
  if (target === 'query') return [{ ...base, source: { parameter: path } }];
  if (target === 'header') return [{ ...base, source: { header: path } }];
  return [{ ...base, meta: { target, path } }];
});
```

Delete `sourceFor`, since this replaces it. The `Hook` type may not declare `data` on a failed result. Read it through
`(result as { data?: unknown }).data`, with a comment naming @hono/zod-validator 0.9.0 as the version that passes it.
Update the hook's doc comment: a pointer names what exists, and a route's query schema is a house query schema or a
`z.strictObject`.

- [ ] **Step 4: Run the package, both targets.** Existing cases asserting pointer `/name` for a missing `name` now
      contradict the spec. They change to the parent pointer.

- [ ] **Step 5: Commit.** Message: `fix(server)!: point error sources at what exists, name unknown keys`,
      trailer
      `BREAKING CHANGE: a missing member points at its parent; a whole-target issue carries pointer "" for a body and no source otherwise; an unrecognized query key is its own 400.`

## Gate and release

### Task 23: Gate the tree cold, then release

- [ ] **Step 1: Clear the incremental state and sweep.**

```bash
pnpm nx show project @zeroxsolutions/query --json | python3 -c 'import json,sys;print(json.load(sys.stdin)["targets"]["typecheck"].get("outputs"))'
find packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
pnpm nx run-many -t lint typecheck build test --skip-nx-cache > "$TMPDIR/jsonapi-conformance-gate.log" 2>&1
grep -E 'Successfully ran targets lint, typecheck, build, test for [0-9]+ projects' "$TMPDIR/jsonapi-conformance-gate.log"
```

Expected: the success line, with the project count `pnpm nx show projects | wc -l` prints.

- [ ] **Step 2: Push the branch, open the PR, read its run.** `gh pr create` into master with a description that
      lists the five releases and ends with the generated-with line. Merge only after the user approves.

- [ ] **Step 3: Release, after the user confirms.** From a clean worktree off the merged master:
  - `pnpm nx release version --projects=@zeroxsolutions/response,@zeroxsolutions/query,@zeroxsolutions/jsonapi,@zeroxsolutions/db,@zeroxsolutions/server --dry-run`.
    Expected: response 0.14.0, query 0.7.0, jsonapi 0.12.0, db 9.2.0, server 0.4.0. Stop and report if any differs.
  - The same command without `--dry-run`.
  - `pnpm nx release changelog <version> --projects=<pkg> --from=<pkg's previous tag> --git-commit=false --git-tag=false`
    for each package. Commit the changelogs as `chore(release): changelogs for the JSON:API conformance release`.
  - Ask the user to approve publishing. Then `pnpm nx release publish --projects=<the five>`, and
    `git push origin HEAD:master --follow-tags`.
