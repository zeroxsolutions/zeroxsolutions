# @zeroxsolutions/cosmic

The DB-agnostic **Cosmic Python** domain toolkit for the ZeroX stack — the building blocks a backend
bounded context composes to model its write side. It ships the `Entity` / `ValueObject` / `AggregateRoot`
bases, the `DomainCommand` / `DomainEvent` / `DomainError` bases, an in-process `MessageBus`, the
`IUnitOfWork` port, and the `Brand` / `IIdGenerator` / `IClock` helpers. **No domain schema, no
framework** — a context composes these primitives; it never re-implements them. Isomorphic — runs
anywhere JS runs.

> The driver-specific **implementation** of `IUnitOfWork` (the `db.transaction` unit of work) and the
> transactional outbox ship from **[`@zeroxsolutions/db`](../db)** (`/postgres`), not here — this package
> is the pure core the domain and its handlers depend on.

## Install

```sh
pnpm add @zeroxsolutions/cosmic
```

Single entry point — everything is a named export of `@zeroxsolutions/cosmic`.

## What it ships

| Export | Kind | Purpose |
| ------ | ---- | ------- |
| `Entity<TId>` | base class | a domain object with a stable identity — equal by `id`, not attributes |
| `ValueObject` | base class | an immutable, identity-less value — equal by its `equalityComponents()` |
| `AggregateRoot<TId>` | base class | the write's consistency boundary — `raise(event)` + `pullEvents()` |
| `DomainCommand` | base class | marker for a write intent, routed by the bus to its one handler |
| `DomainEvent` | base class | a past-tense fact; `type` is the stable wire discriminator |
| `DomainError` | error class | carries a registry `code` the transport maps to the wire error document |
| `MessageBus` | class | `send` a command to its one handler, `publish` an event to all its handlers |
| `IUnitOfWork<TRepos>` | port (type) | run a use case in one atomic transaction (impl in `@zeroxsolutions/db`) |
| `Brand<T, B>` | type | a compile-time nominal brand — `T` at runtime, distinct at the type level |
| `uuidV7IdGenerator` / `IIdGenerator` | value / port | app-assigned, time-ordered **uuid v7** identifiers |
| `systemClock` / `IClock` | value / port | an injectable current instant — deterministic under test |

## Quickstart

### An aggregate that raises events

```ts
import { AggregateRoot, DomainEvent } from '@zeroxsolutions/cosmic';

class ClassCreated extends DomainEvent {
  readonly type = 'class.created';               // stable wire discriminator (survives minification)
  constructor(readonly classId: string) { super(); }
}

class Class extends AggregateRoot<string> {
  static create(id: string): Class {
    const klass = new Class(id);
    klass.raise(new ClassCreated(id));           // recorded; drained later by pullEvents()
    return klass;
  }
}
```

### A value object — equal by value, invariant checked in construction

```ts
import { ValueObject } from '@zeroxsolutions/cosmic';

class Money extends ValueObject {
  constructor(readonly amountMinor: number, readonly currency: string) {
    super();
    if (amountMinor < 0) throw new Error('negative amount');
  }
  protected equalityComponents() { return [this.amountMinor, this.currency]; }
  add(other: Money): Money { return new Money(this.amountMinor + other.amountMinor, this.currency); }
}

new Money(500, 'USD').equals(new Money(500, 'USD')); // true — same value, not the same instance
```

### The message bus — command → one handler, event → many

```ts
import { MessageBus, DomainCommand } from '@zeroxsolutions/cosmic';

class CreateClass extends DomainCommand {
  constructor(readonly name: string, readonly actorId: string) { super(); }
}

const bus = new MessageBus();
bus.onCommand(CreateClass, async (cmd) => { /* load → behave → save */ return newId; });
bus.onEvent(ClassCreated, [async (evt) => { /* in-process reaction */ }]);

const id = await bus.send(new CreateClass('Algebra I', actorId)); // routed to the one handler
```

### A domain error — mapped to the wire by the transport, never here

```ts
import { DomainError } from '@zeroxsolutions/cosmic';

class ClassFull extends DomainError {
  constructor() { super('academics.class.full', 'Class is at capacity'); } // registry code + message
}
// the domain throws it; the transport's central onError maps the `code` to the error document.
```

### One unit of work — aggregate write + events staged together

`IUnitOfWork` is a **port**; its `db.transaction` implementation arrives from `@zeroxsolutions/db`, built by
the transport per invocation and passed into the handler's `deps`. A handler runs its whole use case in one
transaction and stages the aggregate's events to the outbox **in that same transaction**:

```ts
await deps.uow.run(async (repos) => {
  const klass = Class.create(deps.ids.next());
  await repos.classes.save(klass);
  await repos.outbox.stage(klass.pullEvents()); // aggregate rows + outbox rows commit atomically
});
```

## API reference

The version-accurate API **is the shipped types** — every export carries TSDoc compiled into
`dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/cosmic/dist/`. The table above
maps the surface; the types are the source of truth and never drift from the version.

## Building & testing

```sh
nx build cosmic
nx test cosmic
```
