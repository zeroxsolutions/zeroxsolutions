import { SpanStatusCode, type Span } from '@opentelemetry/api';
import type { ISpan } from '../span/port.js';
import { untracedSpan } from '../span/untraced-span.js';

/** Backs the span port with an `@opentelemetry/api` span, whose status codes are `SpanStatusCode` numbers. */
export class OpenTelemetrySpan implements ISpan {
  /** Wraps the span `trace.getActiveSpan()` returned, or answers {@link untracedSpan} where it returned none. */
  static from(span: Span | undefined): ISpan {
    return span === undefined ? untracedSpan : new OpenTelemetrySpan(span);
  }

  constructor(private readonly span: Span) {}

  rename(name: string): void {
    this.span.updateName(name);
  }

  setAttribute(key: string, value: string | number | boolean): void {
    this.span.setAttribute(key, value);
  }

  fail(errorType: string): void {
    this.span.setAttribute('error.type', errorType);
    this.span.setStatus({ code: SpanStatusCode.ERROR });
  }
}
