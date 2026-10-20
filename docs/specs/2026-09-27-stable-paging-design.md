# Stable paging, and a disposable Postgres that does not print notices

Measured at zeroxsolutions `4e3caf3`, travel `origin/master` of 2026-09-27. Closes travel#278, travel#279
and travel#281.

## Why

`BaseRepository.findAll` always pages: it applies `LIMIT` (`DEFAULT_PAGE_SIZE` when the caller names
none) and `OFFSET`. Its order is `buildOrderBy(this.table, options?.sort)`, which translates the caller's
sort clause by clause and adds nothing. Where the sort is empty it orders nothing at all.

SQL defines no order between rows that tie on every sort column. Each page is its own statement, so
two pages can be cut from two different orders of the tied rows: one row lands on both pages and
another on neither. Postgres does this when its plan changes or rows move, which a local run rarely
shows, so every test stays green.

Every travel repository that pages over a non-unique column carries the defect:

| Repository                                            | Default order |
| ----------------------------------------------------- | ------------- |
| `packages/catalogue/.../place-repository.ts:78`       | `name asc`    |
| `packages/catalogue/.../region-repository.ts:17`      | `name asc`    |
| `packages/notification/.../template-repository.ts:29` | `name asc`    |
| `packages/safety/.../embassy-repository.ts:18`        | `name asc`    |

and so does every `?sort=` a caller sends on a column such as `province`. The one read that is correct,
the catalogue's term search, appends `asc(placesTable.id)` itself (`place-repository.ts:217`), because
it builds its own query rather than calling `findAll`.

The fix belongs where the paging happens. A route knows the page but not the table's key, and would
have to put the key into the public `?sort=`. A repository knows both, but four of four forgot, and the
next one will too. `findAll` applies the window and can read the key off the table.

Separately, `startDisposablePostgres` opens its client with `postgres(connectionString)` and no
`onnotice`, so postgres.js prints every server notice as a raw object. The catalogue's search suite
triggers two per statement for a stop-word term (`text-search query contains only stop words or
doesn't contain lexemes, ignored`), and a real failure scrolls past between them.

## The tie-break

`findAll` in `base/postgres/repository.ts` and in `base/d1/repository.ts` orders by the caller's sort
followed by the table's primary key:

```
?sort=-province    [province desc]            ->  ORDER BY province DESC, id ASC
no sort            []                         ->  ORDER BY id ASC
already unique     [name asc, id desc]        ->  ORDER BY name ASC, id DESC
composite key      [createdAt desc] on (tripId, day)
                                              ->  ORDER BY created_at DESC, trip_id ASC, day ASC
no primary key     [n asc]                    ->  ORDER BY n ASC
```

- The key is read from the table, never assumed to be `id`: columns declared `.primaryKey()`, else the
  columns of `getTableConfig(table).primaryKeys[0]`, in declared order. Both `drizzle-orm/pg-core` and
  `drizzle-orm/sqlite-core` export `getTableConfig`.
- A key column the sort already names is not appended again, whatever its direction.
- Appended columns sort `asc`. They only decide between rows the caller's order calls equal, so the
  order the caller asked for is unchanged.
- `SortField.field` is a property key of `getTableColumns(table)`, so a key column is appended under
  its property key, not its SQL name.
- Both branches of each `findAll` take it: the relational `findMany` (`orderBy`) and the plain select.
- `buildOrderBy` keeps its meaning. travel calls it one clause at a time to build the search order
  (`place-repository.ts:215`), and a key appended to each clause would interleave into that order.
- The helper is `totalOrder` in its own module, `utils/total-order.ts`, which `utils/index.ts` does not
  re-export. `utils/filter.ts` is re-exported with `export *`, so a helper placed there would publish
  through `@zeroxsolutions/db/utils`.
- There is no opt-out. Appending a key never changes an order a caller asked for, so no caller needs
  one.
- `BaseViewRepository.findAll` orders nothing and a view has no primary key. It stays as it is.

## Notices from a disposable Postgres

`startDisposablePostgres` passes `onnotice` to `postgres()`:

- `severity` `WARNING`: one line on `console.warn`, `postgres <code>: <message>`.
- Any other severity (`NOTICE`, `INFO`, `LOG`, `DEBUG`): dropped. Both stop-word notices are `NOTICE`.

The signature of `startDisposablePostgres` does not change.

## Tests

`packages/db`:

- `utils/total-order.spec.ts`: the helper against each row of the table above, on a pg table and a sqlite
  table, including a composite key declared with `primaryKey({ columns })` and a key column whose
  property key differs from its SQL name.
- `base/postgres/repository.spec.ts`: rows tied on the sort column, inserted in reverse key order so the
  table's own order and the key order differ, walked one page at a time with `limit: 1`. The pages
  answer the rows in key order. Once through the plain select, once through `include`, once with no
  sort. Without the tie-break each answers insertion order.
- `base/d1/repository.spec.ts`: the same walk against D1.
- `testing/disposable-postgres.spec.ts`: `RAISE NOTICE` inside a `DO` block prints nothing, and
  `RAISE WARNING` prints exactly one line naming its code and message, both read off a spy on `console`.

travel, `packages/catalogue/src/lib/repositories/place-repository.spec.ts`: two places sharing a name,
inserted in reverse id order, walked one page at a time under the default order. The pages answer them
in id order. It pins travel#278 at the consumer, where the defect was reported.

## Delivery

1. zeroxsolutions, one PR: the tie-break, the notice handler, their tests, and `packages/db/README.md`:
   the `sort` line of FindAll Options says `findAll` appends the primary key, the Order Builder entry
   under Utilities says `buildOrderBy` does not, and the Testing Seam says which notices print. Commits are `fix(db): ...`,
   so the release derives a patch. The number is read off the release run, not predicted here.
2. travel, one PR after that release is on the registry:
   - `@zeroxsolutions/db` raised to the released version in the workspace catalog and the lockfile.
   - The paging test above.
   - The comment on `BY_NAME` no longer claims the fallback is what stops a page repeating a row; it
     is the product's default order.
   - travel#281: `await repository.save(stored!)` at `place-aggregate-repository.spec.ts:456` becomes
     `if (!stored) throw new Error('the place saved above must load')`, which is how the same spec
     narrows a load everywhere else. The lint gate then runs with no warning.
   - The region, template and embassy repositories take the fix through the upgrade and are not edited.
