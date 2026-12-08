# @zeroxsolutions/observer

The Subject of the Gang of Four's Observer: the one place a change is announced, with every reaction to
it attached as an observer. An observer that throws or rejects stops neither the observers after it nor
the code that announced the change, and its failure goes to the reporter the Subject was built with.

The package imports no runtime, so the same Subject serves a browser, a worker and a test.

## Install

```sh
pnpm add @zeroxsolutions/observer
```

## The Subject

```ts
import { Subject } from '@zeroxsolutions/observer';

type OrderCompleted = { orderId: string };

const orderCompleted = new Subject<OrderCompleted>({
  report: ({ error, change }) => errorTracker.capture(error, { orderId: change.orderId }),
});

const detach = orderCompleted.attach({ observer: ({ change }) => analytics.track('order_completed', change) });

orderCompleted.notify({ change: { orderId: 'order_1' } });
detach();
```

| Member                    | Does                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `new Subject({ report })` | builds a Subject whose observers' failures go to `report({ error, change })`        |
| `attach({ observer })`    | attaches the observer and answers the call that undoes this attach alone            |
| `detach({ observer })`    | detaches the observer for every caller that attached it                             |
| `notify({ change })`      | hands each observer `{ change }`, in the order they were attached, and never throws |

**Each attach is its own registration.** Two components that attach the same function are both served
until each has called its own detach, and the function is notified once per change meanwhile. A detach
called twice, or after `detach({ observer })`, undoes nothing else.

`notify` runs the observers attached when it is called. One that attaches or detaches an observer while
it runs changes the next `notify`, not the current one.

**An observer is not awaited.** `notify` returns once every observer has been called. A promise an
observer returns is left running, and its rejection is reported like a throw. Work that must follow
other work is one observer doing both, in order.

**A reporter that throws is a bug of its own.** The observers after the failing one still run, and the
reporter's error is raised in a microtask, where the runtime's unhandled-error handler sees it. A browser
or a worker logs it; Node ends the process on it unless an `uncaughtException` handler is installed.

| Type                               | Is                                                                  |
| ---------------------------------- | ------------------------------------------------------------------- |
| `Observer<TChange>`                | `({ change }) => void`, a promise it returns reported if it rejects |
| `ObserverFailure<TChange>`         | `{ error, change }`: what a failed observer leaves                  |
| `ObserverFailureReporter<TChange>` | `(failure) => void`: where the failure goes                         |
