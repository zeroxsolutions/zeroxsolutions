# db-d1-unit-of-work Specification

## Purpose
TBD - created by archiving change add-db-d1-uow-outbox. Update Purpose after archive.
## Requirements
### Requirement: D1 unit-of-work commits aggregate and outbox atomically via batch

The `DrizzleD1UnitOfWork` SHALL implement cosmic `IUnitOfWork<TRepositories>`. During `run(work)`, repositories collect write statements (aggregate save + outbox stage); at the end the collected statements SHALL flush as one D1 `batch()`, which is atomic - all succeed or all roll back.

#### Scenario: Aggregate save and outbox stage commit together

- **WHEN** a handler runs inside `uow.run` and saves an aggregate plus stages its pulled events
- **THEN** both the aggregate rows and the outbox rows are written by a single `batch()`, committing together

#### Scenario: A failing statement aborts the whole batch

- **WHEN** any statement in the collected batch fails
- **THEN** D1 rolls back the entire batch - no aggregate row and no outbox row is persisted

### Requirement: The D1 UoW honors the same port as the Postgres UoW

`DrizzleD1UnitOfWork` SHALL implement the same `IUnitOfWork<TRepositories>` interface (from `@zeroxsolutions/cosmic`) as the Postgres `DrizzleUnitOfWork`, so a command handler written against the port runs unmodified on either driver.

#### Scenario: A cosmic handler runs on both drivers unchanged

- **WHEN** the same command handler (depending only on `IUnitOfWork`) is executed against a Postgres-backed UoW and a D1-backed UoW
- **THEN** the handler source is identical; only the constructed UoW differs

### Requirement: Reads inside work are immediate, not a transactional snapshot

Because D1 has no interactive transactions, a `load` / `findOne` issued inside `work` SHALL read current data immediately and is not part of the atomic batch window. This behavior MUST be documented.

#### Scenario: Load inside work is not snapshotted

- **WHEN** a handler calls a repository `load` inside `work`
- **THEN** the read executes immediately against the database and returns current data (not a transaction-isolated snapshot); the documented contract states that load-then-write consistency requires optimistic locking

