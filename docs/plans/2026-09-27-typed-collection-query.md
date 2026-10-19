# Typed collection query Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client names every filter, sort, fieldset member and include path it sends against the permit
list the backend declared, with a wrong name, operator or value shape failing to compile; the query schema
publishes those names as enums; the resource graph keeps its literals; and a filter or order no column
answers is an expression keyed by its published path.

**Architecture:** `@zeroxsolutions/response` keeps the literal type of each resource and relationship so
`declaredDocumentShape` answers typed fieldsets and include paths. `@zeroxsolutions/query` derives dotted
attribute paths off a response schema (`permitsFor`), types a client query off a permit list
(`ClientCollectionQuery`, `collectionQuery`), renders the root `equals` conditions in the Drupal shorthand,
and declares one query key per permitted name. `@zeroxsolutions/db` resolves a leaf or an order through a
resolver keyed by path before it looks for a column.

**Tech Stack:** TypeScript 5 strict, zod 4.3, `@hono/zod-openapi` 1.x, hono 4.12, drizzle-orm 0.45, Vitest 4
(globals on), nx 21 with `nx release`, pnpm.

**Spec:** `docs/specs/2026-09-27-typed-collection-query-design.md` (this repository).

## Global Constraints

- Work only in `/Users/tus/ZeroXSolutions/zeroxsolutions/.claude/worktrees/typed-query` (branch
  `feat/typed-query`). Never commit in the main checkout. Every command below runs from that directory.
- Run every task through nx: `pnpm nx run @zeroxsolutions/<pkg>:<target>`, one spec as
  `pnpm nx run @zeroxsolutions/<pkg>:test -- <path relative to the package>`. Never call vitest or tsc
  directly.
- `typecheck` is the only target that reads a spec file, so every `*.types.spec.ts` step runs `typecheck`,
  not `test`: an unused `@ts-expect-error` is how a regression shows.
- Every commit touches files under one `packages/<pkg>/` only. A release-triggering commit that also
  touches a file outside every project makes every package resolve a bump.
- A breaking commit is `feat(<pkg>)!:` with a `BREAKING CHANGE: <what>` trailer. `response` and `query`
  break; `db` does not.
- The filter grammar is unchanged: the Drupal shorthand `filter[path]=value` means `equals`, and the long
  form of labelled conditions and groups nests to any depth. `maxDepth` stays each permit list's own bound.
- Never hand-edit a `version` field. A release is run only after the user says so, from a clean tree, with
  `rm -rf packages/<pkg>/dist` first, scoped `--projects=@zeroxsolutions/<pkg>`, and the versioning half
  of its output read before publishing.
- All authored text, code comments included, is plain ASCII.
- Release order is `response`, then `query`, then `db`; `query`'s types read `response`'s, `db`'s read
  `query`'s. Inside the workspace the packages resolve each other by `workspace:*`, so tasks do not wait
  on a release.

## Review Focus

1. A pair of resources naming each other, where one thunk is annotated `(): RelatedResource => ...`: the
   include type stops at that edge's own name instead of widening every fieldset to `Record<string, ...>`.
   Pinned in Task 3.
2. A permit list whose `maxDepth` is absent: the runtime accepts groups at any depth, so the client type
   must accept groups too (bounded at 4 levels for typecheck cost), not refuse them. Pinned in Task 6.
3. A `requires` sibling that sits in an enclosing `and` group or a neighbouring `or` branch: it does not
   count, and the leaf is refused. Pinned in Task 5.
4. A shorthand key rendered for a path that contains a dot (`filter[openState.status]=open`) parses back
   to the same condition, and a value holding a comma or a bracket survives the round trip. Pinned in
   Task 7.
5. A resolver answering `undefined` (an `in` over an empty list): the leaf contributes no condition, as a
   column leaf does, instead of throwing. Pinned in Task 10.

---

### Task 1: Spike the schema's typed input through hono and the document emitter

Throwaway. Nothing from this task is committed except the decision it records in this plan.

**Files:**

- Create (not committed): `packages/server/src/typed-query.spike.spec.ts`
- Modify (committed, docs only): `docs/plans/2026-09-27-typed-collection-query.md`, the "Spike result"
  block at the end of this task

**Interfaces:**

- Consumes: `@hono/zod-openapi` and `hono`, already dependencies of `packages/server`.
- Produces: the recorded answer to two questions Task 9 depends on.

- [ ] **Step 1: Write the spike spec**

```ts
// packages/server/src/typed-query.spike.spec.ts
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { hc, type InferRequestType } from 'hono/client';

type Input = {
  sort?: 'name' | '-name' | `${'name' | '-name'},${string}`;
  'filter[openState.status]'?: 'open' | 'closed' | 'unknown';
} & {
  [key: `filter[${string}][condition][path]`]: string | undefined;
};

const shape = z.looseObject({
  sort: z
    .string()
    .optional()
    .meta({ param: { style: 'form', explode: false } }),
  'filter[openState.status]': z.enum(['open', 'closed', 'unknown']).optional(),
  filter: z
    .record(z.string(), z.object({ condition: z.object({ path: z.enum(['openState.status']) }) }))
    .optional()
    .meta({ param: { style: 'deepObject', explode: true } }),
});

const query = shape.transform((raw) => raw) as unknown as z.ZodPipe<
  z.ZodType<Input, Input>,
  z.ZodTransform<{ parsed: true }, Input>
>;

const route = createRoute({
  method: 'get',
  path: '/places',
  request: { query: query as never },
  responses: { 200: { description: 'ok' } },
});
const app = new OpenAPIHono().openapi(route, (c) => c.body(null, 200));
const client = hc<typeof app>('http://localhost');

type Asked = InferRequestType<(typeof client)['places']['$get']>['query'];

const ok: Asked = { sort: '-name', 'filter[openState.status]': 'open', 'filter[f0][condition][path]': 'x' };
// @ts-expect-error - a shorthand key spelled wrong matches neither the key nor the long-form pattern
const typo: Asked = { 'filter[openState.statu]': 'open' };

describe('spike', () => {
  it('emits the parameters', () => {
    void [ok, typo];
    const document = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 't', version: '1' } });
    console.log(JSON.stringify(document.paths['/places']?.get?.parameters, null, 2));
  });
});
```

- [ ] **Step 2: Run it both ways**

Run: `pnpm nx run @zeroxsolutions/server:typecheck`
Expected: PASS with the `@ts-expect-error` used. If it reports "Unused '@ts-expect-error' directive", hono
does not carry the pattern keys: record "input pattern keys: NO".

Run: `pnpm nx run @zeroxsolutions/server:test -- src/typed-query.spike.spec.ts`
Expected: the printed parameters list shows `sort` with `style: form, explode: false`, one
`filter[openState.status]` parameter with an `enum`, and `filter` with `style: deepObject`. If
`.meta({ param })` is ignored, rerun with `.openapi({ param: { style, explode } })` on a schema built from
the `z` that `@hono/zod-openapi` exports and record which spelling worked.

- [ ] **Step 3: Record the result and delete the spike**

```bash
rm packages/server/src/typed-query.spike.spec.ts
git status --short   # prints nothing under packages/
```

Replace the block below with the two answers, then commit this file alone:

```
Spike result:
- explicit keys typed through InferRequestType: YES
- input pattern keys through InferRequestType: YES
- parameter style spelling that the emitter honours: .meta({ param })
- nested deepObject for `filter` emitted: YES
```

```bash
git add docs/plans/2026-09-27-typed-collection-query.md
git commit -m "docs(query): record the typed-input spike" -- docs/plans/2026-09-27-typed-collection-query.md
```

If "input pattern keys" is NO, Task 9 declares the long-form keys as `Record<string, string | undefined>`
instead of the pattern type, the shorthand keys stay typed, and the builder of Task 8 is what types a
grouped tree. If "nested deepObject" is NO, Task 9 describes `filter` with the description string it has
today and still emits the flat `filter[path]` parameters.

---

### Task 2: Resources and relationships keep their literal types (`response`)

**Files:**

- Modify: `packages/response/src/relationship.ts`
- Modify: `packages/response/src/resource.ts`
- Test: `packages/response/src/resource-literals.types.spec.ts`

**Interfaces:**

- Produces:
  - `RelationshipDef<C = unknown, R extends RelatedResource<any> = RelatedResource<C>>` with
    `readonly related: () => R`.
  - `toOne<const R extends RelatedResource<any>, C = ContextOf<R>>(related: () => R, read, options?: RelationshipOptions<C>): RelationshipDef<C, R>`, and `toMany` the same.
  - `ContextOf<R>`: the `C` a related resource was declared under.
  - `JsonApiResource<A, C, T extends string = string, R extends Readonly<Record<string, RelationshipDef<any, any>>> = Readonly<Record<string, RelationshipDef<C>>>>` with `readonly type: T` and `readonly relationships: R`.
  - `jsonApiResource<const T extends string, A extends ZodObject, const R extends Readonly<Record<string, RelationshipDef<any, any>>> = {}, C = ContextOfRelationships<R>>(type: T, attributes: A, options?: { relationships?: R })`.

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/response/src/resource-literals.types.spec.ts
import { z } from 'zod';
import { jsonApiResource } from './resource.js';
import { toMany, toOne, type RelationshipLoader } from './relationship.js';

interface Load {
  readonly token: string;
}

const media = jsonApiResource('media', z.object({ url: z.string() }));
const loadPlaces: RelationshipLoader<Load> = async () => [];
const places = jsonApiResource('places', z.object({ name: z.string() }), {
  relationships: {
    media: toMany(
      () => media,
      (row) => row['media'],
    ),
  },
});
const items = jsonApiResource('items', z.object({ startsAt: z.string() }), {
  relationships: {
    place: toOne(
      () => places,
      (row) => row['placeId'],
      { load: loadPlaces },
    ),
  },
});

const itemsType: 'items' = items.type;
const placeType: 'places' = items.relationships.place.related().type;
const mediaType: 'media' = items.relationships.place.related().relationships.media.related().type;
// @ts-expect-error - the type name is a literal, not any string
const wrongType: 'places' = items.type;

describe('resource literals', () => {
  it('keeps the runtime values', () => {
    void wrongType;
    expect([itemsType, placeType, mediaType]).toEqual(['items', 'places', 'media']);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: FAIL - `Type 'string' is not assignable to type '"items"'` on `itemsType`, and "Unused
'@ts-expect-error' directive" on `wrongType`.

- [ ] **Step 3: Carry the literals**

In `relationship.ts`, replace `RelationshipDef`, `toOne` and `toMany`:

```ts
/** The context a related resource's loaders run under, read off the resource so a caller never spells it. */
export type ContextOf<R> = R extends RelatedResource<infer C> ? C : unknown;

/** A relationship: the resource it points at, how many, how to read it off a row, and who loads it. */
export interface RelationshipDef<C = unknown, R extends RelatedResource<any> = RelatedResource<C>> {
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
 */
export function toOne<const R extends RelatedResource<any>, C = ContextOf<R>>(
  related: () => R,
  read: (row: Row) => unknown,
  options?: RelationshipOptions<C>,
): RelationshipDef<C, R> {
  return { cardinality: 'one', related, read, load: options?.load };
}

/** Declares a to-many relationship - its `data` is an array of identifiers. The context is inferred as for `toOne`. */
export function toMany<const R extends RelatedResource<any>, C = ContextOf<R>>(
  related: () => R,
  read: (row: Row) => unknown,
  options?: RelationshipOptions<C>,
): RelationshipDef<C, R> {
  return { cardinality: 'many', related, read, load: options?.load };
}
```

`RelatedResource<C>` keeps `readonly type: string` and
`readonly relationships: Readonly<Record<string, RelationshipDef<C, any>>>`, so a literal resource is still
assignable to it.

In `resource.ts`, widen the interface and the function:

```ts
/** The context every loader in a relationship map runs under. */
type ContextOfRelationships<R> = R[keyof R] extends RelationshipDef<infer C, any> ? C : unknown;

/** Per-entity overrides for a resource declaration. */
export interface ResourceOptions<R> {
  /** Relationships this resource declares, keyed by the member name they take in `relationships`. */
  relationships?: R;
}

export interface JsonApiResource<
  A extends ZodObject,
  C = unknown,
  T extends string = string,
  R extends Readonly<Record<string, RelationshipDef<any, any>>> = Readonly<Record<string, RelationshipDef<C>>>,
> extends RelatedResource<C> {
  readonly type: T;
  readonly attributes: A;
  readonly relationships: R;
  // document, collectionDocument, serialize and serializeMany unchanged
}

export function jsonApiResource<
  const T extends string,
  A extends ZodObject,
  const R extends Readonly<Record<string, RelationshipDef<any, any>>> = {},
  C = ContextOfRelationships<R>,
>(type: T, attributes: A, options: ResourceOptions<R> = {}): JsonApiResource<A, C, T, R> {
  const relationships = (options.relationships ?? {}) as R;
  // body unchanged below this line
```

- [ ] **Step 4: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/response:typecheck` then `pnpm nx run @zeroxsolutions/response:test`
Expected: PASS for both. The existing `document-shape.spec.ts` cycle case still compiles, because its
annotated thunk returns the wide `RelatedResource`.

- [ ] **Step 5: Commit**

```bash
git add packages/response/src/relationship.ts packages/response/src/resource.ts packages/response/src/resource-literals.types.spec.ts
git commit -F /tmp/typed-query-task2.msg -- packages/response/src/relationship.ts packages/response/src/resource.ts packages/response/src/resource-literals.types.spec.ts
```

with `/tmp/typed-query-task2.msg` holding:

```
feat(response)!: keep a resource's type, attributes and relationships as literals

Why: a client can only be told which fieldsets and include paths a document
answers if the declaration still knows them as types.

BREAKING CHANGE: toOne and toMany take the related resource as their first type
parameter and infer the loader context; a call passing the context explicitly,
toOne<Ctx>(...), no longer compiles and drops the explicit argument.
```

---

### Task 3: The document graph as types, and a depth-bounded `declaredDocumentShape` (`response`)

**Files:**

- Create: `packages/response/src/document-graph.ts`
- Modify: `packages/response/src/document-shape.ts`
- Modify: `packages/response/src/index.ts` (export `document-graph.js`)
- Test: `packages/response/src/document-graph.types.spec.ts`
- Test: `packages/response/src/document-shape.spec.ts` (two new cases)

**Interfaces:**

- Consumes: `JsonApiResource`, `RelationshipDef`, `RelatedResource` from Task 2.
- Produces:
  - `IncludePath<R, Depth extends number = 3>`
  - `ReachableResource<R, Depth extends number = 3>` (the resources, `R` included) and
    `ReachableType<R, Depth> = ReachableResource<R, Depth>['type']`
  - `Fieldsets<R, Depth extends number = 3> = { [X in ReachableResource<R, Depth> as X['type']]?: readonly FieldName<X>[] }`
  - `FieldName<X> = (keyof AttributesOf<X> | keyof X['relationships']) & string`
  - `declaredDocumentShape<R, const D extends number = 3>(root: R, options?: { maxIncludeDepth?: D }): { fields: { [X in ReachableResource<R, D> as X['type']]: FieldName<X>[] }; include: IncludePath<R, D>[] }`

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/response/src/document-graph.types.spec.ts
import { z } from 'zod';
import type { Fieldsets, IncludePath, ReachableType } from './document-graph.js';
import { jsonApiResource } from './resource.js';
import { toMany, toOne, type RelatedResource } from './relationship.js';

const media = jsonApiResource('media', z.object({ url: z.string(), kind: z.string() }));
const places = jsonApiResource('places', z.object({ name: z.string(), openState: z.object({ status: z.string() }) }), {
  relationships: {
    media: toMany(
      () => media,
      (row) => row['media'],
    ),
  },
});
const items = jsonApiResource('items', z.object({ startsAt: z.string() }), {
  relationships: {
    place: toOne(
      () => places,
      (row) => row['place'],
    ),
  },
});
const trips = jsonApiResource('trips', z.object({ name: z.string() }), {
  relationships: {
    items: toMany(
      () => items,
      (row) => row['items'],
    ),
  },
});

type Paths = IncludePath<typeof trips>;
const paths: Paths[] = ['items', 'items.place', 'items.place.media'];
// @ts-expect-error - `items` has no `media` relationship
const wrongPath: Paths = 'items.media';
// @ts-expect-error - four relationships deep is past the default depth of 3
const tooDeep: IncludePath<typeof trips, 2> = 'items.place.media';

const types: ReachableType<typeof trips>[] = ['trips', 'items', 'places', 'media'];

const fieldsets: Fieldsets<typeof trips> = {
  trips: ['name', 'items'],
  places: ['name', 'openState'],
  media: [],
};
// @ts-expect-error - a fieldset names members, never a path into one
const pathInFieldset: Fieldsets<typeof trips> = { places: ['openState.status'] };
// @ts-expect-error - `regions` is not reachable from `trips`
const unreachable: Fieldsets<typeof trips> = { regions: ['name'] };

// A pair naming each other: the annotated edge contributes its own name and nothing below it.
const authors = jsonApiResource('authors', z.object({ name: z.string() }), {
  relationships: {
    books: toMany(
      (): RelatedResource => books,
      (row) => row['books'],
    ),
  },
});
const books = jsonApiResource('books', z.object({ title: z.string() }), {
  relationships: {
    author: toOne(
      () => authors,
      (row) => row['author'],
    ),
  },
});
const cyclePaths: IncludePath<typeof books>[] = ['author', 'author.books'];
// @ts-expect-error - the wide edge does not widen the fieldsets to any type name
const wideFieldset: Fieldsets<typeof books> = { anything: ['x'] };

describe('document graph types', () => {
  it('costs nothing at runtime', () => {
    void [paths, wrongPath, tooDeep, types, fieldsets, pathInFieldset, unreachable, cyclePaths, wideFieldset];
    expect(true).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: FAIL - "Cannot find module './document-graph.js'".

- [ ] **Step 3: Write the graph types**

```ts
// packages/response/src/document-graph.ts
import type { ZodObject } from 'zod';
import type { RelatedResource } from './relationship.js';

/** Counts a depth down by one; index 0 is where a walk stops. */
type Down = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

type RelationshipsOf<R> = R extends { readonly relationships: infer M } ? M : {};
type RelatedOf<D> = D extends { readonly related: () => infer X } ? X : never;
type TypeOf<X> = X extends { readonly type: infer T extends string } ? T : never;
type AttributesOf<X> = X extends { readonly attributes: ZodObject<infer S> } ? S : {};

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

/** What a fieldset of `X` may name: its attributes and its relationships, which the standard calls its fields. */
export type FieldName<X> = (keyof AttributesOf<X> | keyof RelationshipsOf<X>) & string;

/** A sparse fieldset per reachable type. */
export type Fieldsets<R, Depth extends number = 3> = {
  [X in ReachableResource<R, Depth> as TypeOf<X>]?: readonly FieldName<X>[];
};

/** What `declaredDocumentShape` answers, typed off the same graph. */
export interface TypedDocumentShape<R, Depth extends number> {
  fields: { [X in ReachableResource<R, Depth> as TypeOf<X>]: FieldName<X>[] };
  include: IncludePath<R, Depth>[];
}

/** A resource as far as the graph types care; `RelatedResource` already is one. */
export type GraphRoot = RelatedResource<any>;
```

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm nx run @zeroxsolutions/response:typecheck`
Expected: PASS, every `@ts-expect-error` used.

- [ ] **Step 5: Write the failing runtime cases for the depth bound**

Append to `packages/response/src/document-shape.spec.ts` inside its `describe`:

```ts
it('stops a path at maxIncludeDepth, and answers fieldsets only for the types a kept path reaches', () => {
  const shape = declaredDocumentShape(sessions, { maxIncludeDepth: 1 });
  expect(shape.include).toEqual(['class']);
  expect(Object.keys(shape.fields)).toEqual(['sessions', 'classes']);
});

it('walks three relationships deep by default', () => {
  expect(declaredDocumentShape(sessions).include).toEqual(['class', 'class.subject']);
});
```

Run: `pnpm nx run @zeroxsolutions/response:test -- src/document-shape.spec.ts`
Expected: FAIL - the first case gets `['class', 'class.subject']` and three types.

- [ ] **Step 6: Bound the walk and type the answer**

Replace `packages/response/src/document-shape.ts`:

```ts
import type { FieldName, GraphRoot, TypedDocumentShape } from './document-graph.js';
import type { RelatedResource } from './relationship.js';

/** The fieldsets and relationship paths one resource declaration can answer, as plain data. */
export interface DeclaredDocumentShape {
  fields: Record<string, string[]>;
  include: string[];
}

/**
 * What a client may ask a document to be shaped as, read off the declaration itself - the permit list a query guard
 * needs, without a second copy of it.
 *
 * The attribute keys ARE the projection, so a list written by hand beside them permits a column the resource stopped
 * publishing, or refuses one it started, with both halves compiling and both suites green.
 *
 * `maxIncludeDepth` bounds a path in relationships, 3 by default: the depth a route's own relation load reaches. A
 * fieldset is answered only for a type some kept path reaches, the root included.
 */
export function declaredDocumentShape<R extends GraphRoot, const D extends number = 3>(
  root: R,
  options: { maxIncludeDepth?: D } = {},
): TypedDocumentShape<R, D> {
  const maxDepth = options.maxIncludeDepth ?? 3;
  const reached = new Map<string, RelatedResource<any>>([[root.type, root]]);
  const include: string[] = [];
  // A path never revisits a type: two resources naming each other make `class.subject.class...` infinite, and the
  // second lap addresses the same rows the first one already compounded.
  const walk = (resource: RelatedResource<any>, prefix: string, seen: ReadonlySet<string>, depth: number): void => {
    if (depth >= maxDepth) return;
    for (const [name, def] of Object.entries(resource.relationships)) {
      const related = def.related();
      if (seen.has(related.type)) continue;
      const path = prefix === '' ? name : `${prefix}.${name}`;
      include.push(path);
      reached.set(related.type, related);
      walk(related, path, new Set([...seen, related.type]), depth + 1);
    }
  };
  walk(root, '', new Set([root.type]), 0);
  const fields = Object.fromEntries(
    [...reached.values()].map((resource) => [
      resource.type,
      [...Object.keys(resource.attributes.shape), ...Object.keys(resource.relationships)] as FieldName<
        typeof resource
      >[],
    ]),
  );
  return { fields, include } as TypedDocumentShape<R, D>;
}
```

Add `export * from './document-graph.js';` to `packages/response/src/index.ts` beside the
`document-shape.js` export.

- [ ] **Step 7: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/response:typecheck` then `pnpm nx run @zeroxsolutions/response:test`
Expected: PASS. The existing "walks a cycle once" case still answers `['books', 'books.author']` and
`['author', 'author.books']`.

- [ ] **Step 8: Commit**

```bash
git add packages/response/src/document-graph.ts packages/response/src/document-shape.ts packages/response/src/index.ts packages/response/src/document-graph.types.spec.ts packages/response/src/document-shape.spec.ts
git commit -F /tmp/typed-query-task3.msg -- packages/response/src/document-graph.ts packages/response/src/document-shape.ts packages/response/src/index.ts packages/response/src/document-graph.types.spec.ts packages/response/src/document-shape.spec.ts
```

`/tmp/typed-query-task3.msg`:

```
feat(response)!: type the fieldsets and include paths a document answers

Why: a client told only string[] cannot be stopped from naming a type the
document never carries or a path no relationship makes.

BREAKING CHANGE: declaredDocumentShape answers typed fieldsets and include
paths, walks at most three relationships by default, and answers a fieldset
only for a type a kept path reaches.
```

---

### Task 4: Attribute paths and `permitsFor` (`query`)

**Files:**

- Create: `packages/query/src/attribute-path.ts`
- Create: `packages/query/src/permits-for.ts`
- Modify: `packages/query/src/query-permits.ts` (`requires` on `FilterableField`, `sortRequires` on
  `CollectionQueryPermits`)
- Modify: `packages/query/src/index.ts`
- Test: `packages/query/src/attribute-path.types.spec.ts`
- Test: `packages/query/src/permits-for.spec.ts`

**Interfaces:**

- Produces:
  - `AttributePath<T, Depth extends number = 3>`: dotted paths into `T`; an object steps into members, an
    array into its element.
  - `AttributeValue<T, P extends string>`: the type at `P`, an array unwrapped to its element.
  - `permitsFor<S extends ZodObject>(schema: S)` answering
    `{ filter<const P extends AttributePath<z.output<S>>, const Op extends string>(path: P, operators: readonly Op[], options?: { requires?: readonly AttributePath<z.output<S>>[] }): { [K in P]: FilterableField<Op> & { type: ZodType<AttributeValue<z.output<S>, P>, string> } }; sort<const E extends ...>(entries: readonly E[]): { sortable: SortName<E>[]; sortRequires: Partial<Record<SortName<E>, readonly string[]>> } }`
  - `FilterableField<Op>` gains `requires?: readonly string[]`; `CollectionQueryPermits` gains
    `sortRequires?: Readonly<Partial<Record<Field, readonly Field[]>>>`.

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/query/src/attribute-path.types.spec.ts
import type { AttributePath, AttributeValue } from './attribute-path.js';

interface Place {
  name: string;
  activities: ('beach' | 'diving')[];
  openState: { status: 'open' } | { status: 'closed'; opensAt: string | null };
  costs: { entry?: { amount: number; currency: string } };
}

const paths: AttributePath<Place>[] = ['name', 'activities', 'openState.status', 'costs.entry.amount'];
// @ts-expect-error - no such member
const typo: AttributePath<Place> = 'openState.statu';
// @ts-expect-error - four segments is past the default depth of 3
const deep: AttributePath<{ a: { b: { c: { d: number } } } }> = 'a.b.c.d';

const status: AttributeValue<Place, 'openState.status'> = 'closed';
const activity: AttributeValue<Place, 'activities'> = 'beach';
const amount: AttributeValue<Place, 'costs.entry.amount'> = 100000;

describe('AttributePath', () => {
  it('costs nothing at runtime', () => {
    void [paths, typo, deep, status, activity, amount];
    expect(true).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: FAIL - "Cannot find module './attribute-path.js'".

- [ ] **Step 3: Write the path types**

```ts
// packages/query/src/attribute-path.ts
/** Counts a depth down by one; index 0 is where a walk stops. */
type Down = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

type Leaf = string | number | boolean | bigint | symbol | null | undefined | Date;

/** A list steps into its element, which is what a dotted path addresses on a list (the Drupal convention). */
type Element<T> = T extends readonly (infer E)[] ? E : T;

/** Keys present on every member of a union, so a discriminated union offers its discriminant and shared members. */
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
```

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: PASS.

- [ ] **Step 4: Write the failing runtime spec for `permitsFor`**

```ts
// packages/query/src/permits-for.spec.ts
import { z } from 'zod';
import { permitsFor } from './permits-for.js';

const attributes = z.object({
  name: z.string(),
  activities: z.array(z.enum(['beach', 'diving'])),
  visible: z.boolean(),
  openState: z.discriminatedUnion('status', [
    z.object({ status: z.literal('unknown') }),
    z.object({ status: z.literal('open'), until: z.string() }),
  ]),
  costs: z.object({ entry: z.object({ amount: z.number().int(), currency: z.string().length(3) }).optional() }),
});
const p = permitsFor(attributes);

describe('permitsFor', () => {
  it('reads a number at a nested path off the wire text', () => {
    const { 'costs.entry.amount': amount } = p.filter('costs.entry.amount', ['lte']);
    expect(amount.type.parse('100000')).toBe(100000);
    expect(amount.type.safeParse('').success).toBe(false);
    expect(amount.type.safeParse('1.5').success).toBe(false);
  });

  it('reads a list element as the element type', () => {
    expect(p.filter('activities', ['in']).activities.type.parse('beach')).toBe('beach');
    expect(p.filter('activities', ['in']).activities.type.safeParse('ski').success).toBe(false);
  });

  it('reads a discriminant as the union of its literals', () => {
    const status = p.filter('openState.status', ['equals'])['openState.status'].type;
    expect(status.parse('open')).toBe('open');
    expect(status.safeParse('closed').success).toBe(false);
  });

  it('reads a boolean as the two words and nothing else', () => {
    const visible = p.filter('visible', ['equals']).visible.type;
    expect(visible.parse('false')).toBe(false);
    expect(visible.safeParse('yes').success).toBe(false);
  });

  it('carries requires on the entry and answers sort requirements beside the names', () => {
    expect(
      p.filter('costs.entry.amount', ['lte'], { requires: ['costs.entry.currency'] })['costs.entry.amount'].requires,
    ).toEqual(['costs.entry.currency']);
    expect(p.sort(['name', { path: 'costs.entry.amount', requires: ['costs.entry.currency'] }])).toEqual({
      sortable: ['name', 'costs.entry.amount'],
      sortRequires: { 'costs.entry.amount': ['costs.entry.currency'] },
    });
  });

  it('refuses a path the schema does not hold, at declaration', () => {
    expect(() => p.filter('costs.parking.amount' as never, ['lte'])).toThrow('costs.parking.amount');
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:test -- src/permits-for.spec.ts`
Expected: FAIL - "Cannot find module './permits-for.js'".

- [ ] **Step 5: Write `permitsFor` and the two permit members**

In `query-permits.ts`, add to `FilterableField`:

```ts
  /**
   * Filter paths that must stand beside this one as siblings in the same `and` group, the implicit root included. An
   * amount compared without its currency compares two units, so the guard refuses the leaf instead.
   */
  requires?: readonly string[];
```

and to `CollectionQueryPermits`:

```ts
  /** Filter paths an order needs in the root `and` group - a price ordered with no currency orders two units. */
  sortRequires?: Readonly<Partial<Record<Field, readonly Field[]>>>;
```

```ts
// packages/query/src/permits-for.ts
import { z, type ZodObject, type ZodType } from 'zod';
import type { AttributePath, AttributeValue } from './attribute-path.js';
import type { FilterableField } from './query-permits.js';

/** Steps past the wrappers that change presence, not type. */
function unwrap(schema: ZodType): ZodType {
  let current = schema;
  for (;;) {
    const type = current.def.type;
    if (type === 'optional' || type === 'nullable' || type === 'default' || type === 'readonly') {
      current = (current as unknown as { unwrap(): ZodType }).unwrap();
      continue;
    }
    if (type === 'array') {
      current = (current as z.ZodArray<ZodType>).element;
      continue;
    }
    return current;
  }
}

/** One member of an object, or of every option of a union, which is what a discriminant is. */
function member(schema: ZodType, name: string, path: string): ZodType {
  const current = unwrap(schema);
  if (current instanceof z.ZodObject) {
    const found = current.shape[name] as ZodType | undefined;
    if (found === undefined) throw new Error(`"${path}" names no attribute of the schema.`);
    return found;
  }
  if (current instanceof z.ZodUnion) {
    const options = (current.options as readonly ZodType[]).map((option) => unwrap(member(option, name, path)));
    const literals = options.flatMap((option) => (option instanceof z.ZodLiteral ? [...option.values] : [null]));
    return literals.every((value): value is string => typeof value === 'string')
      ? z.enum(literals as [string, ...string[]])
      : z.union(options as [ZodType, ZodType, ...ZodType[]]);
  }
  throw new Error(`"${path}" steps into a value that has no members.`);
}

/** The type at a dotted path, read by walking the schema itself. */
function schemaAt(schema: ZodObject, path: string): ZodType {
  return unwrap(path.split('.').reduce<ZodType>((current, name) => member(current, name, path), schema));
}

/** The schema a query-string value is read through: the wire is text, and the attribute's own type decides it. */
function wireType(leaf: ZodType): ZodType {
  switch (leaf.def.type) {
    case 'number':
      return z.string().trim().min(1).pipe(z.coerce.number()).pipe(leaf);
    case 'boolean':
      return z
        .enum(['true', 'false'])
        .transform((word) => word === 'true')
        .pipe(leaf);
    default:
      return leaf;
  }
}

type SortEntry<P extends string> = P | { path: P; requires: readonly P[] };
type SortName<E> = E extends { path: infer P extends string } ? P : E & string;

/**
 * Declares a permit list's path-keyed families off the attributes a document publishes, so every name it grants is a
 * path the client reads back and every filter value is one that attribute holds.
 *
 * @throws Error at declaration on a path the schema does not hold, before any request reaches it
 */
export function permitsFor<S extends ZodObject>(schema: S) {
  type T = z.output<S>;
  return {
    filter<const P extends AttributePath<T>, const Op extends string>(
      path: P,
      operators: readonly Op[],
      options: { requires?: readonly AttributePath<T>[] } = {},
    ): { [K in P]: FilterableField<Op> & { type: ZodType<AttributeValue<T, P>, string> } } {
      const entry: FilterableField<Op> = { operators, type: wireType(schemaAt(schema, path)) };
      if (options.requires !== undefined) entry.requires = options.requires;
      return { [path]: entry } as { [K in P]: FilterableField<Op> & { type: ZodType<AttributeValue<T, P>, string> } };
    },
    sort<const E extends SortEntry<AttributePath<T>>>(
      entries: readonly E[],
    ): { sortable: SortName<E>[]; sortRequires: Partial<Record<SortName<E>, readonly string[]>> } {
      const sortable: string[] = [];
      const sortRequires: Record<string, readonly string[]> = {};
      for (const entry of entries) {
        const path = typeof entry === 'string' ? entry : entry.path;
        schemaAt(schema, path);
        sortable.push(path);
        if (typeof entry !== 'string') sortRequires[path] = entry.requires;
      }
      return { sortable, sortRequires } as {
        sortable: SortName<E>[];
        sortRequires: Partial<Record<SortName<E>, readonly string[]>>;
      };
    },
  };
}
```

Add `export * from './attribute-path.js';` and `export * from './permits-for.js';` to
`packages/query/src/index.ts`.

- [ ] **Step 6: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/query:typecheck` then `pnpm nx run @zeroxsolutions/query:test`
Expected: PASS. If zod 4.3's `def.type` names differ from `'optional' | 'nullable' | 'default' |
'readonly' | 'array' | 'number' | 'boolean'`, the first `permitsFor` case fails with the name it saw; use
that name.

- [ ] **Step 7: Commit**

```bash
git add packages/query/src/attribute-path.ts packages/query/src/permits-for.ts packages/query/src/query-permits.ts packages/query/src/index.ts packages/query/src/attribute-path.types.spec.ts packages/query/src/permits-for.spec.ts
git commit -m "feat(query): declare filter and sort names as paths off the published attributes" -- packages/query/src/attribute-path.ts packages/query/src/permits-for.ts packages/query/src/query-permits.ts packages/query/src/index.ts packages/query/src/attribute-path.types.spec.ts packages/query/src/permits-for.spec.ts
```

---

### Task 5: The guard enforces `requires` (`query`)

**Files:**

- Modify: `packages/query/src/guard-query.ts`
- Test: `packages/query/src/guard-query.spec.ts` (new `describe('requires')`)

**Interfaces:**

- Consumes: `FilterableField.requires`, `CollectionQueryPermits.sortRequires` from Task 4.
- Produces: `guardCollectionQuery` throws `QueryNotPermitted('filter', ...)` for a leaf missing a sibling it
  requires, and `QueryNotPermitted('sort', ...)` for an order missing a root leaf it requires.

- [ ] **Step 1: Write the failing cases**

Append to `packages/query/src/guard-query.spec.ts`:

```ts
describe('requires', () => {
  const permits = {
    filterable: {
      amount: { operators: ['lte'], requires: ['currency'] },
      currency: { operators: ['equals'] },
      name: { operators: ['equals'] },
    },
    sortable: ['amount'],
    sortRequires: { amount: ['currency'] },
  } as const;
  const base = { offset: 0, limit: 20, sort: [], fields: {} };
  const amount = { field: 'amount', operator: 'lte', value: '100' };
  const currency = { field: 'currency', operator: 'equals', value: 'VND' };

  it('passes a leaf whose required sibling stands beside it in the root', () => {
    expect(() => guardCollectionQuery({ ...base, filter: [amount, currency] }, permits)).not.toThrow();
  });

  it('passes it inside a nested and group holding both', () => {
    const filter = [{ conjunction: 'and' as const, children: [amount, currency] }];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).not.toThrow();
  });

  it('refuses it alone', () => {
    expect(() => guardCollectionQuery({ ...base, filter: [amount] }, permits)).toThrow(QueryNotPermitted);
  });

  it('refuses it when the sibling sits in an enclosing group only', () => {
    const filter = [
      currency,
      { conjunction: 'or' as const, children: [amount, { field: 'name', operator: 'equals', value: 'x' }] },
    ];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).toThrow('"amount" needs "currency"');
  });

  it('refuses it when the sibling sits in a neighbouring branch', () => {
    const filter = [{ conjunction: 'or' as const, children: [amount, currency] }];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).toThrow('"amount" needs "currency"');
  });

  it('refuses an order whose required leaf is not in the root', () => {
    const sort = [{ field: 'amount', direction: 'asc' as const }];
    expect(() => guardCollectionQuery({ ...base, sort, filter: [] }, permits)).toThrow(
      'Sorting by "amount" needs "currency"',
    );
    expect(() => guardCollectionQuery({ ...base, sort, filter: [currency] }, permits)).not.toThrow();
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:test -- src/guard-query.spec.ts`
Expected: FAIL - the four refusal cases do not throw.

- [ ] **Step 2: Check requirements where the tree is walked**

In `guard-query.ts`, add above `guardCollectionQuery`:

```ts
/**
 * Refuses a leaf whose `requires` has no sibling in its own `and` group. A sibling in an enclosing group does not
 * count, and neither does one across an `or`: either lets the leaf match on its own, which is the comparison
 * `requires` exists to rule out.
 */
function assertRequires(
  nodes: readonly FilterTree<RawFilterCondition>[],
  conjunction: 'and' | 'or',
  filterable: NonNullable<CollectionQueryPermits['filterable']>,
): void {
  const present =
    conjunction === 'and'
      ? new Set(nodes.filter((node) => !isGroup(node)).map((node) => (node as RawFilterCondition).field))
      : new Set<string>();
  for (const node of nodes) {
    if (isGroup(node)) {
      assertRequires(node.children, node.conjunction, filterable);
      continue;
    }
    for (const needed of filterable[node.field]?.requires ?? []) {
      if (!present.has(needed))
        throw refuse('filter', `"${node.field}" needs "${needed}" beside it in the same and group.`);
    }
  }
}
```

In `guardCollectionQuery`, after the sort loop add:

```ts
const rootFields = new Set(
  parsed.filter.filter((node) => !isGroup(node)).map((node) => (node as RawFilterCondition).field),
);
for (const order of parsed.sort) {
  for (const needed of permits.sortRequires?.[order.field] ?? []) {
    if (!rootFields.has(needed)) throw refuse('sort', `Sorting by "${order.field}" needs "${needed}" in the filter.`);
  }
}
```

and after `assertBounds(parsed.filter, permits);` add `assertRequires(parsed.filter, 'and', filterable);`.

- [ ] **Step 3: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/query:typecheck` then `pnpm nx run @zeroxsolutions/query:test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/query/src/guard-query.ts packages/query/src/guard-query.spec.ts
git commit -m "feat(query): refuse a filter or an order missing the sibling it requires" -- packages/query/src/guard-query.ts packages/query/src/guard-query.spec.ts
```

---

### Task 6: The client query type (`query`)

**Files:**

- Create: `packages/query/src/client-query.ts`
- Modify: `packages/query/src/index.ts`
- Test: `packages/query/src/client-query.types.spec.ts`

**Interfaces:**

- Consumes: `CollectionQueryPermits`, `FilterableField` (Task 4).
- Produces:
  - `ClientFilterCondition<P>`, `ClientFilterNode<P, Depth>`, `ClientSortField<P>`, `ClientFieldsets<P>`,
    `ClientInclude<P>`
  - `ClientCollectionQuery<P> = { filter?: readonly ClientFilterNode<P, DepthOf<P>>[]; sort?: readonly ClientSortField<P>[]; fields?: ClientFieldsets<P>; include?: readonly ClientInclude<P>[]; offset?: number; limit?: number }`
  - `FilterableOf<P>`, `SortableOf<P>`, `EqualsPathOf<P>`, `WireValueOf<P, F>` (used by Task 9)

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/query/src/client-query.types.spec.ts
import { z } from 'zod';
import type { ClientCollectionQuery } from './client-query.js';

const status = z.enum(['open', 'closed', 'unknown']);
const amount = z.string().pipe(z.coerce.number());

const permits = {
  filterable: {
    'openState.status': { operators: ['equals', 'in'], type: status },
    'costs.entry.amount': { operators: ['lte', 'between'], type: amount },
    name: { operators: ['isNull'] },
  },
  sortable: ['name', 'costs.entry.amount'],
  fields: { places: ['name', 'media'], media: ['url'] },
  computed: { places: ['openState'] },
  include: ['media'],
  maxDepth: 2,
} as const;

type Q = ClientCollectionQuery<typeof permits>;

const ok: Q = {
  filter: [
    { field: 'openState.status', operator: 'in', value: ['open', 'closed'] },
    { field: 'costs.entry.amount', operator: 'between', value: { to: 100000 } },
    { field: 'name', operator: 'isNull' },
    { conjunction: 'or', children: [{ field: 'openState.status', operator: 'equals', value: 'open' }] },
  ],
  sort: [{ field: 'costs.entry.amount', direction: 'desc' }],
  fields: { places: ['name', 'openState'], media: [] },
  include: ['media'],
};
// @ts-expect-error - operator not granted on this field
const badOperator: Q = { filter: [{ field: 'openState.status', operator: 'lte', value: 'open' }] };
// @ts-expect-error - value outside the attribute's own values
const badValue: Q = { filter: [{ field: 'openState.status', operator: 'equals', value: 'true' }] };
// @ts-expect-error - `in` takes a list
const badShape: Q = { filter: [{ field: 'openState.status', operator: 'in', value: 'open' }] };
// @ts-expect-error - an amount is a number in the domain, not the wire text
const wireValue: Q = { filter: [{ field: 'costs.entry.amount', operator: 'lte', value: '100' }] };
// @ts-expect-error - not sortable
const badSort: Q = { sort: [{ field: 'openState.status', direction: 'asc' }] };
// @ts-expect-error - not a member of places
const badField: Q = { fields: { places: ['province'] } };
// @ts-expect-error - not a permitted path
const badInclude: Q = { include: ['media.owner'] };
// @ts-expect-error - maxDepth 2 allows one level of group, not two
const tooDeep: Q = { filter: [{ conjunction: 'and', children: [{ conjunction: 'or', children: [] }] }] };

type Flat = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } }; maxDepth: 1 }>;
// @ts-expect-error - maxDepth 1 allows no group
const noGroup: Flat = { filter: [{ conjunction: 'or', children: [] }] };

type Unbounded = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } } }>;
const nested: Unbounded = {
  filter: [
    {
      conjunction: 'or',
      children: [{ conjunction: 'and', children: [{ field: 'name', operator: 'equals', value: 'x' }] }],
    },
  ],
};

describe('ClientCollectionQuery', () => {
  it('costs nothing at runtime', () => {
    void [ok, badOperator, badValue, badShape, wireValue, badSort, badField, badInclude, tooDeep, noGroup, nested];
    expect(true).toBe(true);
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: FAIL - "Cannot find module './client-query.js'".

- [ ] **Step 2: Write the types**

```ts
// packages/query/src/client-query.ts
import type { output, input, ZodType } from 'zod';

/** Counts a depth down by one; index 0 is where a walk stops. */
type Down = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8];

/** A permit list without `maxDepth` accepts any depth at runtime; the type stops at four levels to bound its cost. */
type UNBOUNDED_DEPTH = 5;

export type FilterableOf<P> = P extends { readonly filterable?: infer F } ? NonNullable<F> : {};
export type SortableOf<P> = P extends { readonly sortable?: readonly (infer S extends string)[] } ? S : never;
type DepthOf<P> = P extends { readonly maxDepth: infer D extends number } ? D : UNBOUNDED_DEPTH;
type OperatorsOf<P, F extends keyof FilterableOf<P>> = FilterableOf<P>[F] extends {
  readonly operators: readonly (infer Op extends string)[];
}
  ? Op
  : never;
type TypeOf<P, F extends keyof FilterableOf<P>> = FilterableOf<P>[F] extends { readonly type: infer T extends ZodType }
  ? T
  : undefined;

/** The domain value a field compares: the output of its declared type, or the text itself where it declares none. */
type DomainValue<P, F extends keyof FilterableOf<P>> = TypeOf<P, F> extends ZodType ? output<TypeOf<P, F>> : string;

/** What the wire carries for one value of a field: the input of its declared type, text where that is not text. */
export type WireValueOf<P, F extends keyof FilterableOf<P>> =
  TypeOf<P, F> extends ZodType ? (input<TypeOf<P, F>> extends string ? input<TypeOf<P, F>> : string) : string;

/** The shape an operator's value takes, which is the executor's vocabulary. */
type ValueFor<Op, V> = Op extends 'in' | 'notIn'
  ? readonly V[]
  : Op extends 'between' | 'notBetween'
    ? { readonly from?: V; readonly to?: V }
    : Op extends 'isNull' | 'isNotNull'
      ? never
      : V;

/** One condition, discriminated on `field`, whose operator and value are those the permit list grants that field. */
export type ClientFilterCondition<P> = {
  [F in keyof FilterableOf<P> & string]: {
    [Op in OperatorsOf<P, F>]: [ValueFor<Op, DomainValue<P, F>>] extends [never]
      ? { readonly field: F; readonly operator: Op; readonly value?: undefined }
      : { readonly field: F; readonly operator: Op; readonly value: ValueFor<Op, DomainValue<P, F>> };
  }[OperatorsOf<P, F>];
}[keyof FilterableOf<P> & string];

/** A node at a depth: a condition, or a group while the permit list's `maxDepth` leaves room for its children. */
export type ClientFilterNode<P, Depth extends number> =
  | ClientFilterCondition<P>
  | (Depth extends 0 | 1
      ? never
      : { readonly conjunction: 'and' | 'or'; readonly children: readonly ClientFilterNode<P, Down[Depth]>[] });

export interface ClientSortField<P> {
  readonly field: SortableOf<P>;
  readonly direction: 'asc' | 'desc';
}

type FieldsOf<P> = P extends { readonly fields?: infer F } ? NonNullable<F> : {};
type ComputedOf<P> = P extends { readonly computed?: infer C } ? NonNullable<C> : {};
type NamesIn<M, T> = T extends keyof M ? (M[T] extends readonly (infer N extends string)[] ? N : never) : never;

/** A sparse fieldset per permitted type; a computed name is one a client may ask for. */
export type ClientFieldsets<P> = {
  readonly [T in (keyof FieldsOf<P> | keyof ComputedOf<P>) & string]?: readonly (
    | NamesIn<FieldsOf<P>, T>
    | NamesIn<ComputedOf<P>, T>
  )[];
};

export type ClientInclude<P> = P extends { readonly include?: readonly (infer I extends string)[] } ? I : never;

/** The query a client writes against a permit list `P`, declared `as const`. */
export interface ClientCollectionQuery<P> {
  readonly filter?: readonly ClientFilterNode<P, DepthOf<P>>[];
  readonly sort?: readonly ClientSortField<P>[];
  readonly fields?: ClientFieldsets<P>;
  readonly include?: readonly ClientInclude<P>[];
  readonly offset?: number;
  readonly limit?: number;
}

/** The paths a shorthand `filter[path]=value` may name: those granting `equals`. */
export type EqualsPathOf<P> = {
  [F in keyof FilterableOf<P> & string]: 'equals' extends OperatorsOf<P, F> ? F : never;
}[keyof FilterableOf<P> & string];
```

Add `export * from './client-query.js';` to `packages/query/src/index.ts`.

- [ ] **Step 3: Run it to see it pass**

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: PASS, every `@ts-expect-error` used.

- [ ] **Step 4: Commit**

```bash
git add packages/query/src/client-query.ts packages/query/src/index.ts packages/query/src/client-query.types.spec.ts
git commit -m "feat(query): type the query a client writes off the permit list" -- packages/query/src/client-query.ts packages/query/src/index.ts packages/query/src/client-query.types.spec.ts
```

---

### Task 7: The renderer writes the shorthand where it can (`query`)

**Files:**

- Modify: `packages/query/src/render-query.ts`
- Test: `packages/query/src/render-query.spec.ts`

**Interfaces:**

- Consumes: `ClientCollectionQuery` (Task 6), `parseCollectionQuery` (unchanged).
- Produces: `renderCollectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string>` for a root
  `equals` condition writes `filter[<path>]=<value>`; every other condition keeps the long form.

- [ ] **Step 1: Write the failing cases**

Append to `packages/query/src/render-query.spec.ts`:

```ts
describe('the shorthand', () => {
  const permits = {
    filterable: {
      'openState.status': { operators: ['equals', 'in'] },
      name: { operators: ['equals', 'contains'] },
    },
    maxDepth: 2,
  } as const;

  it('writes a root equals condition as filter[path]', () => {
    expect(
      renderCollectionQuery({ filter: [{ field: 'openState.status', operator: 'equals', value: 'open' }] }),
    ).toEqual({
      'filter[openState.status]': 'open',
    });
  });

  it('keeps the long form for any other operator and for a condition inside a group', () => {
    const rendered = renderCollectionQuery({
      filter: [
        { field: 'name', operator: 'contains', value: 'hoi' },
        { conjunction: 'or', children: [{ field: 'name', operator: 'equals', value: 'x' }] },
      ],
    });
    expect(rendered['filter[f0][condition][operator]']).toBe('contains');
    expect(rendered['filter[f2][condition][path]']).toBe('name');
    expect(rendered['filter[f2][condition][memberOf]']).toBe('f1');
  });

  it('parses back to the query it rendered, a dotted path and a comma-holding value included', () => {
    const filter = [
      { field: 'openState.status', operator: 'equals', value: 'open' },
      { field: 'name', operator: 'equals', value: 'a,b [c]' },
      { field: 'openState.status', operator: 'in', value: ['open', 'closed'] },
    ] as const;
    const parsed = parseCollectionQuery(renderCollectionQuery({ filter }), permits);
    expect(parsed.filter).toEqual(filter);
  });
});
```

(import `parseCollectionQuery` from `./query-parser.js` at the top of the file if it is not imported.)

Run: `pnpm nx run @zeroxsolutions/query:test -- src/render-query.spec.ts`
Expected: FAIL - the first case gets the long form.

- [ ] **Step 2: Render the shorthand**

In `render-query.ts`, change `renderNodes` so a root condition whose operator is `equals` and whose value
is a scalar writes the shorthand, and give `renderCollectionQuery` the typed signature:

```ts
function renderNodes(
  nodes: readonly FilterTree<unknown>[],
  parent: string | undefined,
  into: Record<string, string>,
  counter: { next: number },
): void {
  for (const node of nodes) {
    if (!isGroup(node)) {
      const condition = node as RenderableCondition;
      // The Drupal shorthand means `equals`, and it can only say so at the root: it carries no memberOf.
      const scalar = condition.value === null || typeof condition.value !== 'object';
      if (parent === undefined && condition.operator === 'equals' && scalar && condition.value !== undefined) {
        into[`filter[${condition.field}]`] = String(condition.value);
        continue;
      }
    }
    const label = `f${counter.next++}`;
    if (isGroup(node)) {
      into[`filter[${label}][group][conjunction]`] = node.conjunction;
      if (parent !== undefined) into[`filter[${label}][group][memberOf]`] = parent;
      renderNodes(node.children, label, into, counter);
      continue;
    }
    const condition = node as RenderableCondition;
    into[`filter[${label}][condition][path]`] = condition.field;
    into[`filter[${label}][condition][operator]`] = condition.operator;
    renderValue(`filter[${label}][condition][value]`, condition.value, into);
    if (parent !== undefined) into[`filter[${label}][condition][memberOf]`] = parent;
  }
}

/**
 * Renders a query object into the flat parameter map a caller must send, so a caller composes a query as data rather
 * than as a string. A root `equals` condition takes the shorthand `filter[path]=value`, the form JSON:API recommends;
 * every other condition takes the long form, which alone carries an operator and a `memberOf`.
 */
export function renderCollectionQuery<P>(query: ClientCollectionQuery<P> | RenderableCollectionQuery): Record<string, string> {
```

The body below the signature is unchanged. Add `import type { ClientCollectionQuery } from './client-query.js';`.
`RenderableCollectionQuery` stays in the union because a gateway forwarding a guarded
`PermittedCollectionQuery` renders what its guard already checked; Task 8 narrows that path.

- [ ] **Step 3: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/query:typecheck` then `pnpm nx run @zeroxsolutions/query:test`
Expected: PASS. An existing render case that asserted the long form for a root `equals` now fails;
change its expectation to the shorthand, because that is the new rendering this task introduces.

- [ ] **Step 4: Commit**

```bash
git add packages/query/src/render-query.ts packages/query/src/render-query.spec.ts
git commit -F /tmp/typed-query-task7.msg -- packages/query/src/render-query.ts packages/query/src/render-query.spec.ts
```

`/tmp/typed-query-task7.msg`:

```
feat(query)!: render a root equals condition in the filter shorthand

Why: filter[path]=value is the form JSON:API recommends and the only one a
document can enumerate as a parameter.

BREAKING CHANGE: renderCollectionQuery writes filter[<path>]=<value> for a root
equals condition instead of the long form. Both parse to the same tree.
```

---

### Task 8: The builder, and a forward typed by the service's permits (`query`)

**Files:**

- Create: `packages/query/src/collection-query-builder.ts`
- Modify: `packages/query/src/render-query.ts` (drop the untyped `RenderableCollectionQuery` arm)
- Modify: `packages/query/src/index.ts`
- Test: `packages/query/src/collection-query-builder.types.spec.ts`

**Interfaces:**

- Consumes: `ClientCollectionQuery` (Task 6), `renderCollectionQuery` (Task 7), `PermittedCollectionQuery`.
- Produces:
  - `collectionQuery<P>(query: ClientCollectionQuery<P>): CollectionQueryInput<P>` (the type Task 9 declares;
    until Task 9 lands, `Record<string, string>`)
  - `renderCollectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string>` only.
  - `PermittedCollectionQuery<L, P>` is assignable to `ClientCollectionQuery<P>` for the same `P`.

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/query/src/collection-query-builder.types.spec.ts
import { collectionQuery } from './collection-query-builder.js';
import { renderCollectionQuery } from './render-query.js';
import type { PermittedCollectionQuery } from './collection-query.js';

const permits = {
  filterable: { name: { operators: ['equals'] } },
  sortable: ['name'],
  fields: { places: ['name'] },
  include: [],
} as const;

const built = collectionQuery<typeof permits>({ filter: [{ field: 'name', operator: 'equals', value: 'x' }] });
// @ts-expect-error - a name the permit list does not grant
collectionQuery<typeof permits>({ filter: [{ field: 'province', operator: 'equals', value: 'x' }] });
// @ts-expect-error - bare strings no longer render
renderCollectionQuery({ sort: [{ field: 'anything', direction: 'asc' }] });

declare const guarded: PermittedCollectionQuery<{ field: 'name'; operator: 'equals'; value: string }, typeof permits>;
const forwarded = renderCollectionQuery<typeof permits>(guarded);

describe('collectionQuery', () => {
  it('renders what it was given', () => {
    void forwarded;
    expect(built).toEqual({ 'filter[name]': 'x' });
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: FAIL - "Cannot find module './collection-query-builder.js'".

- [ ] **Step 2: Write the builder and narrow the renderer**

```ts
// packages/query/src/collection-query-builder.ts
import type { ClientCollectionQuery } from './client-query.js';
import { renderCollectionQuery } from './render-query.js';

/**
 * A query a client sends, checked against the permit list `P` it is written for and rendered as the parameters the
 * route reads. `P` is the gateway's own permit list, imported as a type, so nothing of the gateway reaches the bundle.
 */
export function collectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string> {
  return renderCollectionQuery<P>(query);
}
```

In `render-query.ts`, change the signature to
`export function renderCollectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string>` and read
the members through a local `const plain = query as RenderableCollectionQuery;` in the body.

If `forwarded` fails to compile because `PermittedCollectionQuery`'s `sort` is `SortField[]` (a `string`
field), narrow `GuardedCollectionQuery`'s `sort` in `collection-query.ts` to
`{ field: SortableOf<P>; direction: 'asc' | 'desc' }[]` inside `PermittedCollectionQuery` (the guard
already refuses any other name, so the narrower type states what it answers).

Add `export * from './collection-query-builder.js';` to `packages/query/src/index.ts`.

- [ ] **Step 3: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/query:typecheck` then `pnpm nx run @zeroxsolutions/query:test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/query/src/collection-query-builder.ts packages/query/src/render-query.ts packages/query/src/collection-query.ts packages/query/src/index.ts packages/query/src/collection-query-builder.types.spec.ts
git commit -F /tmp/typed-query-task8.msg -- packages/query/src/collection-query-builder.ts packages/query/src/render-query.ts packages/query/src/collection-query.ts packages/query/src/index.ts packages/query/src/collection-query-builder.types.spec.ts
```

`/tmp/typed-query-task8.msg`:

```
feat(query)!: build a client query against the permit list it is written for

Why: a query built from bare strings compiles with any name, operator or value.

BREAKING CHANGE: renderCollectionQuery takes a query typed by a permit list and
no longer accepts bare strings.
```

---

### Task 9: The query schema names its keys and the document enumerates them (`query`)

Read the "Spike result" block of Task 1 first; the fallbacks it names apply here.

**Files:**

- Modify: `packages/query/src/query-schema.ts`
- Modify: `packages/query/package.json` (devDependencies `@hono/zod-openapi` `^1.4.0`, `hono` `^4.12.27`)
- Modify: `packages/query/src/collection-query-builder.ts` (return `CollectionQueryInput<P>`)
- Test: `packages/query/src/query-schema.spec.ts` (emitted document cases)
- Test: `packages/query/src/query-schema.types.spec.ts`

**Interfaces:**

- Consumes: `SortableOf`, `EqualsPathOf`, `WireValueOf`, `ClientFieldsets`, `ClientInclude` (Task 6).
- Produces:
  - `CollectionQueryInput<P>`: `page[offset]`, `page[limit]`, `sort`, `include`, one `fields[<type>]` per
    type, one `filter[<path>]` per equality path, and the long-form pattern keys.
  - `ResourceQueryInput<P>`: the `fields[<type>]` and `include` keys alone.
  - `collectionQuerySchema(permits)`'s input type is `CollectionQueryInput<P>`; `resourceQuerySchema`'s is
    `ResourceQueryInput<P>`. The output types are unchanged.

- [ ] **Step 1: Add the dev dependencies**

```bash
pnpm --filter @zeroxsolutions/query add -D @hono/zod-openapi@^1.4.0 hono@^4.12.27
```

- [ ] **Step 2: Write the failing type spec**

```ts
// packages/query/src/query-schema.types.spec.ts
import { z } from 'zod';
import type { input } from 'zod';
import { collectionQuerySchema } from './query-schema.js';

const permits = {
  filterable: {
    'openState.status': { operators: ['equals', 'in'], type: z.enum(['open', 'closed', 'unknown']) },
    name: { operators: ['contains'] },
  },
  sortable: ['name'],
  fields: { places: ['name', 'openState'] },
  include: ['media'],
} as const;

type In = input<ReturnType<typeof collectionQuerySchema<typeof permits>>>;

const ok: In = {
  sort: '-name',
  'fields[places]': 'name,openState',
  include: 'media',
  'filter[openState.status]': 'open',
  'filter[f0][condition][path]': 'name',
  'filter[f0][condition][operator]': 'contains',
  'filter[f0][condition][value]': 'hoi',
};
// @ts-expect-error - a shorthand key for a path granting no equals
const noEquals: In = { 'filter[name]': 'x' };
// @ts-expect-error - a shorthand key spelled wrong
const typo: In = { 'filter[openState.statu]': 'open' };
// @ts-expect-error - a value the attribute does not hold
const badValue: In = { 'filter[openState.status]': 'true' };
// @ts-expect-error - a sort token outside sortable
const badSort: In = { sort: 'province' };
// @ts-expect-error - a fieldset for a type the permits do not name
const badType: In = { 'fields[regions]': 'name' };

describe('the schema input', () => {
  it('costs nothing at runtime', () => {
    void [ok, noEquals, typo, badValue, badSort, badType];
    expect(true).toBe(true);
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:typecheck`
Expected: FAIL - `ok` is fine but every `@ts-expect-error` is unused, because the input is a loose map.

- [ ] **Step 3: Write the failing document cases**

Append to `packages/query/src/query-schema.spec.ts`:

```ts
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';

describe('the emitted parameters', () => {
  const permits = {
    filterable: {
      'openState.status': { operators: ['equals'], type: z.enum(['open', 'closed', 'unknown']) },
      name: { operators: ['contains'] },
    },
    sortable: ['name'],
    fields: { places: ['name'] },
    include: ['media'],
  } as const;
  const route = createRoute({
    method: 'get',
    path: '/places',
    request: { query: collectionQuerySchema(permits) },
    responses: { 200: { description: 'ok' } },
  });
  const app = new OpenAPIHono().openapi(route, (c) => c.body(null, 200));
  const parameters = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 't', version: '1' } }).paths['/places']
    ?.get?.parameters as { name: string; style?: string; explode?: boolean; schema: Record<string, unknown> }[];
  const named = (name: string) => parameters.find((parameter) => parameter.name === name);

  it('publishes sort as a list of tokens', () => {
    expect(named('sort')).toMatchObject({
      style: 'form',
      explode: false,
      schema: { type: 'array', items: { enum: ['name', '-name'] } },
    });
  });

  it('publishes one parameter per equality path, typed by the attribute', () => {
    expect(named('filter[openState.status]')?.schema).toMatchObject({ enum: ['open', 'closed', 'unknown'] });
    expect(named('filter[name]')).toBeUndefined();
  });

  it('publishes the long form with its paths and operators enumerated', () => {
    expect(named('filter')).toMatchObject({ style: 'deepObject' });
    expect(JSON.stringify(named('filter')?.schema)).toContain('"contains"');
  });

  it('publishes each fieldset and include as a list of names', () => {
    expect(named('fields[places]')?.schema).toMatchObject({ type: 'array', items: { enum: ['name'] } });
    expect(named('include')?.schema).toMatchObject({ type: 'array', items: { enum: ['media'] } });
  });
});
```

Run: `pnpm nx run @zeroxsolutions/query:test -- src/query-schema.spec.ts`
Expected: FAIL - `sort` is emitted as a string with a description.

- [ ] **Step 4: Declare the keys**

In `query-schema.ts`, add the input types and a `commaList` helper, and build the shape per name. Use the
parameter-style spelling the spike recorded; the code below is written with `.meta({ param })`.

```ts
import type { ClientFieldsets, ClientInclude, EqualsPathOf, SortableOf, WireValueOf } from './client-query.js';

type CommaList<T extends string> = T | `${T},${string}`;
type LongFormKey =
  | `filter[${string}][condition][${'path' | 'operator' | 'memberOf'}]`
  | `filter[${string}][condition][value]`
  | `filter[${string}][condition][value][${string}]`
  | `filter[${string}][group][${'conjunction' | 'memberOf'}]`;
type FieldsetKeys<P> = {
  [T in keyof ClientFieldsets<P> & string as `fields[${T}]`]?:
    | ''
    | CommaList<NonNullable<ClientFieldsets<P>[T]>[number]>;
};

/** What a read-one's query string may carry: the two document families, one key per permitted type. */
export type ResourceQueryInput<P> = FieldsetKeys<P> & { include?: CommaList<ClientInclude<P>> };

/** What a collection's query string may carry, one key per permitted name. */
export type CollectionQueryInput<P> = ResourceQueryInput<P> & {
  'page[offset]'?: string;
  'page[limit]'?: string;
  sort?: CommaList<SortableOf<P> | `-${SortableOf<P>}`>;
} & { [F in EqualsPathOf<P> as `filter[${F}]`]?: WireValueOf<P, F> } & { [K in LongFormKey]?: string };

/** A comma-separated list whose items the document enumerates. */
function commaList(names: readonly string[], description: string): ZodType {
  return z
    .string()
    .optional()
    .describe(description)
    .meta({ param: { style: 'form', explode: false }, type: 'array', items: { type: 'string', enum: [...names] } });
}
```

Inside `collectionQuerySchema`, replace the `sort` and `filter` blocks:

```ts
const sortable = permits.sortable ?? [];
if (sortable.length > 0) {
  shape['sort'] = commaList(
    sortable.flatMap((name) => [name, `-${name}`]),
    'Comma-separated sort fields; a leading `-` sorts descending.',
  );
}

const filterable = Object.entries(permits.filterable ?? {}).filter(
  (entry): entry is [string, FilterableField] => entry[1] !== undefined,
);
for (const [path, declared] of filterable) {
  if (declared.operators.includes('equals')) {
    shape[`filter[${path}]`] = (declared.type ?? z.string()).optional().describe(`\`${path}\` equals this value.`);
  }
}
if (filterable.length > 0) {
  const condition = z.object({
    path: z.enum(filterable.map(([path]) => path) as [string, ...string[]]),
    operator: z.enum([...new Set(filterable.flatMap(([, { operators }]) => operators))] as [string, ...string[]]),
    value: z.unknown().optional(),
    memberOf: z.string().optional(),
  });
  const group = z.object({ conjunction: z.enum(['and', 'or']), memberOf: z.string().optional() });
  shape['filter'] = z
    .record(z.string(), z.union([z.object({ condition }), z.object({ group })]))
    .optional()
    .describe(
      'Labelled conditions and groups: `filter[<label>][condition][path|operator|value|memberOf]`, ' +
        '`filter[<label>][group][conjunction|memberOf]`. Operators per path: ' +
        filterable.map(([field, { operators }]) => `\`${field}\` (${operators.join(', ')})`).join(', ') +
        '.',
    )
    .meta({ param: { style: 'deepObject', explode: true } });
}
```

In `documentShapeParams`, build `fields[<type>]` and `include` with `commaList(names, <the current
description without its "Permitted:" tail>)`.

Change the declared return types of both schema functions so their input is the new type:

```ts
export function collectionQuerySchema<const P extends CollectionQueryPermits & { filterItem: ZodType }>(
  permits: P,
): z.ZodPipe<
  z.ZodType<CollectionQueryInput<P>, CollectionQueryInput<P>>,
  z.ZodTransform<PermittedCollectionQuery<ReturnType<P['filterItem']['parse']>, P>, CollectionQueryInput<P>>
>;
```

(the same change to the second overload with `unknown`, and `ResourceQueryInput<P>` on
`resourceQuerySchema`). The implementation keeps `z.looseObject(shape).transform(...)` and returns it
`as never` through the overloads: the runtime object is the same, the declared input is the precise one.

In `collection-query-builder.ts`, change the return type to `CollectionQueryInput<P>` and cast the render
result to it.

- [ ] **Step 5: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/query:typecheck` then `pnpm nx run @zeroxsolutions/query:test`
Expected: PASS. If `named('filter')` has no `style` and the spike recorded "nested deepObject: NO", replace
that case with `expect(named('filter')?.description).toContain('contains')` and keep the rest.

- [ ] **Step 6: Commit**

```bash
git add packages/query/src/query-schema.ts packages/query/src/collection-query-builder.ts packages/query/package.json packages/query/src/query-schema.spec.ts packages/query/src/query-schema.types.spec.ts pnpm-lock.yaml
git commit -F /tmp/typed-query-task9.msg -- packages/query/src/query-schema.ts packages/query/src/collection-query-builder.ts packages/query/package.json packages/query/src/query-schema.spec.ts packages/query/src/query-schema.types.spec.ts pnpm-lock.yaml
```

`/tmp/typed-query-task9.msg`:

```
feat(query)!: declare one query key per permitted name, and enumerate them

Why: a loose map of strings lets hono type every query as an index signature
and lets the document name its permitted values in prose only.

BREAKING CHANGE: collectionQuerySchema and resourceQuerySchema declare their
input as the permitted keys; a hand-built query naming an undeclared key no
longer compiles.
```

`pnpm-lock.yaml` sits outside every project, so this commit resolves a bump for every package. Before the
release in Task 12, scope it with `--projects=@zeroxsolutions/query` and read the versioning half.

---

### Task 10: A resolver per filter path no column holds (`db`)

**Files:**

- Modify: `packages/db/src/utils/filter.ts`
- Test: `packages/db/src/utils/filter.spec.ts` (new `describe('resolvers')`, real Postgres like its siblings)
- Test: `packages/db/src/utils/filter-resolvers.types.spec.ts`

**Interfaces:**

- Consumes: `FilterableOf` from `@zeroxsolutions/query` (Task 6).
- Produces:
  - `export type FilterResolver = (leaf: FilterValue) => SQL | undefined;`
  - `export type FilterResolvers<TTable extends FilterableTable, P> = { readonly [F in Exclude<keyof FilterableOf<P> & string, keyof TTable['_']['columns'] & string>]: FilterResolver };`
  - `FilterQuery` gains `resolvers?: Readonly<Record<string, FilterResolver>>`.

- [ ] **Step 1: Write the failing type spec**

```ts
// packages/db/src/utils/filter-resolvers.types.spec.ts
import { sql } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import type { FilterResolvers } from './filter.js';

const places = pgTable('places', { id: text('id').primaryKey(), name: text('name') });
const permits = {
  filterable: {
    name: { operators: ['equals'] },
    'openState.status': { operators: ['equals'] },
    activities: { operators: ['in'] },
  },
} as const;

const ok = {
  'openState.status': () => sql`true`,
  activities: () => sql`true`,
} satisfies FilterResolvers<typeof places, typeof permits>;
// @ts-expect-error - a permitted path no column holds needs its resolver
const missing = { activities: () => sql`true` } satisfies FilterResolvers<typeof places, typeof permits>;
// @ts-expect-error - a resolver for a path the permit list does not grant
const extra = { ...ok, province: () => sql`true` } satisfies FilterResolvers<typeof places, typeof permits>;

describe('FilterResolvers', () => {
  it('costs nothing at runtime', () => {
    void [ok, missing, extra];
    expect(true).toBe(true);
  });
});
```

Run: `pnpm nx run @zeroxsolutions/db:typecheck`
Expected: FAIL - `FilterResolvers` is not exported.

- [ ] **Step 2: Write the failing runtime cases**

Append to `packages/db/src/utils/filter.spec.ts`, using the table and the disposable Postgres its other
Postgres cases already set up (read the file's first 60 lines for their names; the example below calls
them `items`, `db` and `seed`):

```ts
describe('resolvers', () => {
  const resolvers = {
    // stands in for an expression no column holds: an item whose name starts with the value
    'label.prefix': (leaf: FilterValue) =>
      leaf.operator === 'equals' ? sql`${items.name} like ${`${String(leaf.value)}%`}` : undefined,
    'label.any': (leaf: FilterValue) =>
      leaf.operator === 'in' && leaf.value.length > 0 ? inArray(items.name, leaf.value as string[]) : undefined,
  };

  it('resolves a leaf through its resolver before looking for a column', async () => {
    const where = buildFilterConditions({
      table: items,
      filter: [{ field: 'label.prefix', operator: 'equals', value: 'a' }],
      resolvers,
    });
    expect((await db.select().from(items).where(where)).map((row) => row.name).sort()).toEqual(['alpha', 'apple']);
  });

  it('resolves inside an or group', async () => {
    const filter = [
      {
        conjunction: 'or' as const,
        children: [
          { field: 'label.prefix', operator: 'equals' as const, value: 'b' },
          { field: 'name', operator: 'equals' as const, value: 'alpha' },
        ],
      },
    ];
    const where = buildFilterConditions({ table: items, filter, resolvers });
    expect((await db.select().from(items).where(where)).map((row) => row.name).sort()).toEqual(['alpha', 'beta']);
  });

  it('lets a resolver contribute nothing, as an empty in does on a column', () => {
    expect(
      buildFilterConditions({ table: items, filter: [{ field: 'label.any', operator: 'in', value: [] }], resolvers }),
    ).toBeUndefined();
  });

  it('still refuses a name neither a resolver nor a column answers', () => {
    expect(() =>
      buildFilterConditions({
        table: items,
        filter: [{ field: 'label.other', operator: 'equals', value: 'a' }],
        resolvers,
      }),
    ).toThrow(UnknownQueryField);
  });
});
```

The seed must hold rows named `alpha`, `apple` and `beta`; add them to that suite's seed if absent.

Run: `pnpm nx run @zeroxsolutions/db:test -- src/utils/filter.spec.ts`
Expected: FAIL - `UnknownQueryField` on `label.prefix`.

- [ ] **Step 3: Resolve through the resolver first**

In `filter.ts`:

```ts
import type { FilterableOf } from '@zeroxsolutions/query';

/** An expression for one published path no column holds. `undefined` contributes no condition, like an empty `in`. */
export type FilterResolver = (leaf: FilterValue) => SQL | undefined;

/**
 * One resolver for each filter path the permit list `P` grants that is not a column of the table, and none for any
 * other name: a path permitted without an expression, or an expression for a path nobody permits, fails to compile.
 */
export type FilterResolvers<TTable extends FilterableTable, P> = {
  readonly [F in Exclude<keyof FilterableOf<P> & string, keyof TTable['_']['columns'] & string>]: FilterResolver;
};

/** What a filter may reach: the table to resolve fields against, the tree to build, and the paths no column holds. */
export interface FilterQuery<TTable extends FilterableTable = FilterableTable> {
  table: TTable;
  filter?: FilterNode[] | undefined;
  resolvers?: Readonly<Record<string, FilterResolver>> | undefined;
}

interface BuildContext {
  columns: Columns;
  caseInsensitiveOperator: boolean;
  resolvers: Readonly<Record<string, FilterResolver>>;
}
```

At the top of `buildCondition`:

```ts
const resolve = context.resolvers[filter.field];
if (resolve !== undefined) return resolve(filter);
```

and in `buildFilterConditions` pass `resolvers: resolvers ?? {}` into the context, destructuring
`resolvers` beside `table` and `filter`.

- [ ] **Step 4: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/db:typecheck` then `pnpm nx run @zeroxsolutions/db:test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/utils/filter.ts packages/db/src/utils/filter.spec.ts packages/db/src/utils/filter-resolvers.types.spec.ts
git commit -m "feat(db): resolve a filter path no column holds through its own expression" -- packages/db/src/utils/filter.ts packages/db/src/utils/filter.spec.ts packages/db/src/utils/filter-resolvers.types.spec.ts
```

---

### Task 11: An order per path no column holds, and the field assertion that knows the resolvers (`db`)

**Files:**

- Modify: `packages/db/src/utils/filter.ts` (`buildOrderBy`)
- Modify: `packages/db/src/utils/assert-queryable-fields.ts`
- Test: `packages/db/src/utils/filter.spec.ts` (order case)
- Test: `packages/db/src/utils/assert-queryable-fields.spec.ts`

**Interfaces:**

- Produces:
  - `buildOrderBy(table, sort, options?: { resolvers?: Readonly<Record<string, () => SQL | Column>> }): SQL[]`
  - `assertQueryableFields(query, allow, resolved?: { filterable?: readonly string[]; sortable?: readonly string[] }): void`

- [ ] **Step 1: Write the failing cases**

Append to the `resolvers` describe of `filter.spec.ts`:

```ts
it('orders by a resolved expression in the direction asked', async () => {
  const orderBy = buildOrderBy(items, [{ field: 'label.length', direction: 'desc' }], {
    resolvers: { 'label.length': () => sql`length(${items.name})` },
  });
  const rows = await db
    .select()
    .from(items)
    .orderBy(...orderBy, asc(items.name));
  expect(rows[0]?.name).toBe('alpha');
});
```

Append to `assert-queryable-fields.spec.ts`:

```ts
it('accepts a filter or a sort name a resolver answers', () => {
  const query = {
    filter: [{ field: 'label.prefix', operator: 'equals' as const, value: 'a' }],
    sort: [{ field: 'label.length', direction: 'asc' as const }],
  };
  expect(() =>
    assertQueryableFields(
      query,
      { filterable: [], sortable: [] },
      { filterable: ['label.prefix'], sortable: ['label.length'] },
    ),
  ).not.toThrow();
  expect(() => assertQueryableFields(query, { filterable: [], sortable: [] })).toThrow(InvalidQueryFilter);
});
```

Run: `pnpm nx run @zeroxsolutions/db:test -- src/utils/filter.spec.ts` and
`pnpm nx run @zeroxsolutions/db:test -- src/utils/assert-queryable-fields.spec.ts`
Expected: FAIL - `UnknownQueryField` on `label.length`; the assertion throws `InvalidQueryFilter` in the
first expectation.

- [ ] **Step 2: Implement both**

In `buildOrderBy`, add the third parameter and resolve before the column:

```ts
export function buildOrderBy<TTable extends PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>>(
  table: TTable,
  sort: SortField[] | undefined,
  options: { resolvers?: Readonly<Record<string, () => SQL | Column>> } = {},
): SQL[] {
  if (!sort || sort.length === 0) return [];

  const columns = getTableColumns(table);
  const clauses: SQL[] = [];

  for (const item of sort) {
    const expression = options.resolvers?.[item.field]?.() ?? columns[item.field];

    if (!expression) throw new UnknownQueryField(item.field);

    if (item.direction === 'desc') clauses.push(desc(expression));
    else clauses.push(asc(expression));
  }

  return clauses;
}
```

In `assert-queryable-fields.ts`:

```ts
export function assertQueryableFields<TSelect>(
  query: Partial<Pick<GuardedCollectionQuery<FilterValue>, 'filter' | 'sort'>> | undefined,
  allow: QueryableFields<TSelect>,
  resolved: { filterable?: readonly string[]; sortable?: readonly string[] } = {},
): void {
  // Widened to `string`: the membership check runs against client-supplied names, not keys of TSelect.
  const filterable = [...(allow.filterable as readonly string[]), ...(resolved.filterable ?? [])];
  const sortable = [...(allow.sortable as readonly string[]), ...(resolved.sortable ?? [])];
  assertFilterNodes(query?.filter ?? [], filterable);
  for (const order of query?.sort ?? []) {
    if (!sortable.includes(order.field)) {
      throw new InvalidQuerySort(order.field);
    }
  }
}
```

Document the third parameter in its docblock: `@param resolved - the names a resolver answers, which no
row key could list`.

- [ ] **Step 3: Run the package gate**

Run: `pnpm nx run @zeroxsolutions/db:typecheck` then `pnpm nx run @zeroxsolutions/db:test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/utils/filter.ts packages/db/src/utils/assert-queryable-fields.ts packages/db/src/utils/filter.spec.ts packages/db/src/utils/assert-queryable-fields.spec.ts
git commit -m "feat(db): order by a path no column holds, and admit resolved names" -- packages/db/src/utils/filter.ts packages/db/src/utils/assert-queryable-fields.ts packages/db/src/utils/filter.spec.ts packages/db/src/utils/assert-queryable-fields.spec.ts
```

---

### Task 12: Whole-repository gate and the three releases

Stop before Step 3 and ask the user whether to release; a publish is outward and cannot be taken back.

- [ ] **Step 1: Run the gate cold**

```bash
find packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
pnpm nx run-many -t lint typecheck build test --skip-nx-cache > /tmp/typed-query-gate.$$.log 2>&1
grep -E 'Successfully ran targets lint, typecheck, build, test for 13 projects' /tmp/typed-query-gate.$$.log
```

Expected: the grep prints the line. Anything else is red; read the failed target before calling it yours.

- [ ] **Step 2: Push the branch and open the PR**

```bash
git push -u origin feat/typed-query
gh pr create --base master --title "feat: a collection query typed from the document it reads" --body-file /tmp/typed-query-pr.md
```

`/tmp/typed-query-pr.md` names the spec, the three packages and their bumps, the spike result, and ends
with the attribution line the session gives.

- [ ] **Step 3: Release, once the PR is merged and the user says so**

For each package in order `response`, `query`, `db`, from an up-to-date clean `master` checkout in a fresh
worktree:

```bash
rm -rf packages/<pkg>/dist
pnpm nx release --projects=@zeroxsolutions/<pkg> --dry-run   # read the VERSIONING half: which projects bump, to what
pnpm nx release --projects=@zeroxsolutions/<pkg>
```

Expected versions: `response` next major, `query` `1.0.0`, `db` next minor. If the versioning half bumps a
dependent it will not publish, publish it too with `pnpm nx release publish --projects=<that dependent>`.
