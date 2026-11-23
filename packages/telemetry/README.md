# @zeroxsolutions/telemetry

The span port every trigger writes, `ISpan`, with one adapter per runtime, and what a failed unit of work
records: the type the failure is grouped by and the attributes of the exception's log record, each as the
OpenTelemetry conventions spell them.

The root imports no runtime. `@zeroxsolutions/telemetry/cloudflare` adapts a Cloudflare Workers `Span`, and
`@zeroxsolutions/telemetry/opentelemetry` an `@opentelemetry/api` span. `@zeroxsolutions/queue` and
`@zeroxsolutions/server` write their spans through `ISpan`, so either adapter serves both.

## Install

```sh
pnpm add @zeroxsolutions/telemetry
```

Both runtimes are optional peers: `@cloudflare/workers-types` (5.20260925.1 or later, types only) for
`./cloudflare`, and `@opentelemetry/api` for `./opentelemetry`.

## The port

| Member                     | Writes                                                     |
| -------------------------- | ---------------------------------------------------------- |
| `rename(name)`             | the span's name, a class of spans such as a route template |
| `setAttribute(key, value)` | one attribute                                              |
| `fail(errorType)`          | `error.type` and status Error                              |

A span whose work succeeded is never failed. `untracedSpan` is the span of work no trace records: it
takes every call and drops it, so a caller never branches on a runtime that has no span open.

| Export               | Is                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------- |
| `errorType(error)`   | an `Error`'s `name`, or the `typeof` of anything else thrown                        |
| `exceptionOf(error)` | `{ 'exception.type', 'exception.message'? }`, the exception log record's attributes |

`errorType` reads `name`, which every house error class sets in its constructor, so the type is the
class's own name however the bundle renames the class. `exception.type` is `errorType` too, so the log
record and the span's `error.type` name one failure alike. `exception.message` is left out where the
thrown value carries no non-empty message. The span gets no exception event: the log record is the one
place the exception is written.

## On Cloudflare Workers

```ts
import { getLogger } from '@logtape/logtape';
import { tracing } from 'cloudflare:workers';
import { errorType, exceptionOf } from '@zeroxsolutions/telemetry';
import { CloudflareSpan } from '@zeroxsolutions/telemetry/cloudflare';

const logger = getLogger(['billing', 'invoice-job']);

const span = CloudflareSpan.from(tracing.getActiveSpan());
span.rename('invoice-job');
try {
  await issueInvoices();
} catch (error) {
  span.fail(errorType(error));
  logger.error('invoice.job.failed', exceptionOf(error));
  throw error;
}
```

`CloudflareSpan.from` answers `untracedSpan` where `getActiveSpan()` returns none. Around a span
`tracing.enterSpan` opens, wrap the span it hands the callback: `new CloudflareSpan(span)`.

## On OpenTelemetry

```ts
import { trace } from '@opentelemetry/api';
import { errorType } from '@zeroxsolutions/telemetry';
import { OpenTelemetrySpan } from '@zeroxsolutions/telemetry/opentelemetry';

trace.getTracer('billing').startActiveSpan('invoice-job', async (otel) => {
  const span = new OpenTelemetrySpan(otel);
  try {
    await issueInvoices();
  } catch (error) {
    span.fail(errorType(error));
    throw error;
  } finally {
    otel.end();
  }
});
```

`fail` sets the status as `SpanStatusCode.ERROR`. `OpenTelemetrySpan.from(trace.getActiveSpan())`
answers `untracedSpan` where there is no active span. The span stays the caller's to end.
