# @zeroxsolutions/cosmic

The DB-agnostic **Cosmic Python** domain toolkit for the ZeroX stack — the building blocks a backend
bounded context composes to model its write side. It ships the `Entity` / `ValueObject` / `AggregateRoot`
bases, the `DomainCommand` / `DomainEvent` bases, an in-process `MessageBus` with the `bootstrap` that
wires it, the handler / unit-of-work / outbox **ports**, and the `IIdGenerator` / `IClock` helpers. **No domain schema, no framework** — a context composes these primitives; it never
re-implements them. Isomorphic — runs anywhere JS runs.

> The driver-specific **implementation** of `IUnitOfWork` (the `db.transaction` unit of work) and the
> transactional outbox ship from **[`@zeroxsolutions/db`](../db)** (`/postgres`), not here — this package
> is the pure core the domain and its handlers depend on.

## Install

```sh
pnpm add @zeroxsolutions/cosmic tsyringe reflect-metadata
```

Single entry point — everything is a named export of `@zeroxsolutions/cosmic`.

`tsyringe` is a **peer**, not a dependency: its container registry is a module singleton, so a second
copy in the tree resolves nothing. Only `bootstrap` touches it; the bases, the bus and the ports are
container-free.

## What it ships

| Export                               | Kind         | Purpose                                                                           |
| ------------------------------------ | ------------ | --------------------------------------------------------------------------------- |
| `Entity<TId>`                        | base class   | a domain object with a stable identity — equal by `id`, not attributes            |
| `ValueObject`                        | base class   | an immutable, identity-less value — equal by its `equalityComponents()`           |
| `AggregateRoot<TId>`                 | base class   | the write's consistency boundary — `raise(event)` + `pullEvents()`                |
| `DomainCommand`                      | base class   | marker for a write intent, routed by the bus to its one handler                   |
| `DomainEvent`                        | base class   | a past-tense fact; `type` is the stable wire discriminator                        |
| `MessageBus`                         | class        | `send` a command to its one handler, `publish` an event to all its handlers       |
| `bootstrap`                          | function     | build a bus from a DI container, wired from what each registered handler declares |
| `ICommandHandler` / `IEventHandler`  | port (type)  | the handler class shape `bootstrap` reads — each declares the message it handles  |
| `IUnitOfWork<TScope>`                | port (type)  | run a use case in one atomic transaction (impl in `@zeroxsolutions/db`)           |
| `IOutboxWriter`                      | port (type)  | stage domain events inside that same transaction (impl in `@zeroxsolutions/db`)   |
| `uuidV7IdGenerator` / `IIdGenerator` | value / port | app-assigned, time-ordered **uuid v7** identifiers                                |
| `systemClock` / `IClock`             | value / port | an injectable current instant — deterministic under test                          |

## Quickstart

### An aggregate that raises events

```ts
import { AggregateRoot, DomainEvent } from '@zeroxsolutions/cosmic';

class ClassCreated extends DomainEvent {
  readonly type = 'class.created'; // stable wire discriminator (survives minification)
  constructor(readonly classId: string) {
    super();
  }
}

class Class extends AggregateRoot<string> {
  static create(id: string): Class {
    const klass = new Class(id);
    klass.raise(new ClassCreated(id)); // recorded; drained later by pullEvents()
    return klass;
  }
}
```

### A value object — equal by value, invariant checked in construction

```ts
import { ValueObject } from '@zeroxsolutions/cosmic';

class Money extends ValueObject {
  constructor(
    readonly amountMinor: number,
    readonly currency: string,
  ) {
    super();
    if (amountMinor < 0) throw new Error('negative amount');
  }
  protected equalityComponents() {
    return [this.amountMinor, this.currency];
  }
  add(other: Money): Money {
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }
}

new Money(500, 'USD').equals(new Money(500, 'USD')); // true — same value, not the same instance
```

### The message bus — command → one handler, event → many

```ts
import { MessageBus, DomainCommand } from '@zeroxsolutions/cosmic';

class CreateClass extends DomainCommand {
  constructor(
    readonly name: string,
    readonly actorId: string,
  ) {
    super();
  }
}

const bus = new MessageBus();
bus.onCommand(CreateClass, async (cmd) => {
  /* load → behave → save */ return newId;
});
bus.onEvent(ClassCreated, [
  async (evt) => {
    /* in-process reaction */
  },
]);

const id = await bus.send(new CreateClass('Algebra I', actorId)); // routed to the one handler
```

### `bootstrap` — the bus wired from what each handler declares

A context does not hand-write this wiring. Handlers implement `ICommandHandler` / `IEventHandler`,
declare the message they handle, and register themselves under one token per family; `bootstrap`
resolves each family off the per-invocation container and wires the bus from those declarations, so
adding a handler touches one file:

```ts
import { bootstrap } from '@zeroxsolutions/cosmic';
import './handlers/index.js'; // side effect only: loading it IS what registers the handlers
// omit it and bootstrap raises, naming the token

const bus = bootstrap(container, { commandHandler: TOKENS.COMMAND_HANDLER });
```

Name only the families the context has. A named token with nothing registered under it **throws**
rather than yielding an empty bus, because the usual cause is that missing side-effect import and an
empty bus would only surface much later, complaining about a message. `isRegistered` is checked up the
parent chain, since handlers register on the root container while a transport passes a per-request
child.

### A domain error — a plain typed fact, mapped to the wire by the transport, never here

```ts
// A domain error is a plain `Error` subclass carrying only domain data — no code, no status, no base.
class ClassFull extends Error {
  constructor() {
    super('Class is at capacity');
  }
}
// the domain throws it; the transport's central onError maps the error TYPE to a status + error
// document via its own registry (see @zeroxsolutions/jsonapi's defineErrorMap / createDomainErrorResolver).
```

### One unit of work — aggregate write + events staged together

`IUnitOfWork` is a **port**; its `db.transaction` implementation arrives from `@zeroxsolutions/db`, built by
the transport per invocation and injected into the handler by token. A handler runs its whole use case in one
transaction and stages the aggregate's events to the outbox **in that same transaction**:

```ts
await this.uow.run(async (tx) => {
  // tx = whatever the impl binds to the transaction
  const klass = Class.create(this.ids.next());
  await tx.resolve<IClassAggregateRepository>(TOKENS.CLASS_AGGREGATE_REPOSITORY).save(klass);
  await tx.resolve<IOutboxWriter>(TOKENS.OUTBOX).stage(klass.pullEvents()); // both rows commit atomically
});
```

The port is generic in what each `run` hands back, so an implementation can bind a transaction-scoped
**container** and the handler resolves the one repository it writes through. Resolving at the point of
use is the point: a handler that receives an object carrying every repository the context owns cannot
say which ones it actually needs, and its tests end up stubbing seams it never calls.

## API reference

The version-accurate API **is the shipped types** — every export carries TSDoc compiled into
`dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/cosmic/dist/`. The table above
maps the surface; the types are the source of truth and never drift from the version.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/cosmic
pnpm nx test @zeroxsolutions/cosmic
```
