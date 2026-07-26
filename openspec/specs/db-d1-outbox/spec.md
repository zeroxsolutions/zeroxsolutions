# db-d1-outbox Specification

## Purpose
TBD - created by archiving change add-db-d1-uow-outbox. Update Purpose after archive.
## Requirements
### Requirement: D1 outbox table stores staged domain events

`outboxTable` SHALL be a SQLite table with a uuid v7 id (generated app-side), the event `type`, the event `payload` stored as text, an `occurredAt` timestamp, and a nullable `publishedAt`. A NULL `publishedAt` means not yet published.

#### Scenario: A staged event row matches the contract

- **WHEN** an event is staged to the outbox
- **THEN** the row has a uuid v7 id, the event type, a text payload, an `occurredAt`, and a NULL `publishedAt`

### Requirement: DrizzleOutbox stages, pulls, and marks on D1

`DrizzleOutbox` SHALL expose `stage(events)`, `pullUnpublished(limit)`, and `markPublished(ids, publishedAt)`, mirroring the Postgres outbox. `stage` SHALL write its rows into the caller's batch so they commit atomically with the aggregate write.

#### Scenario: Staged events commit atomically with the aggregate

- **WHEN** `stage` is called inside `uow.run` alongside an aggregate save
- **THEN** the outbox insert is part of the same `batch()` and commits or rolls back with the aggregate rows

#### Scenario: Relay pulls unpublished and marks sent

- **WHEN** the relay calls `pullUnpublished(limit)` then `markPublished(ids, now)`
- **THEN** `pullUnpublished` returns rows with NULL `publishedAt` ordered by `occurredAt`, and `markPublished` sets `publishedAt` on exactly those ids

