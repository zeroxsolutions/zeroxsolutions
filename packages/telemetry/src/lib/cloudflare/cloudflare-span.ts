/// <reference types="@cloudflare/workers-types" />
import type { ISpan } from '../span/port.js';
import { untracedSpan } from '../span/untraced-span.js';

/**
 * The part of a Workers `Span` {@link CloudflareSpan} calls, so a fake needs nothing else. Each call's return is
 * dropped: `Span` returns itself, which only `Span` can.
 */
export type WorkersSpan = {
  [Method in 'updateName' | 'setAttribute' | 'setStatus']: (...args: Parameters<Span[Method]>) => unknown;
};

/**
 * Backs the span port with a Cloudflare Workers `Span`, whose status codes are the specification's names. Needs
 * `@cloudflare/workers-types` 5.20260925.1 or later, the first to declare `setStatus` and `updateName`.
 */
export class CloudflareSpan implements ISpan {
  /** Wraps the span `tracing.getActiveSpan()` returned, or answers {@link untracedSpan} where it returned none. */
  static from(span: WorkersSpan | undefined): ISpan {
    return span === undefined ? untracedSpan : new CloudflareSpan(span);
  }

  constructor(private readonly span: WorkersSpan) {}

  rename(name: string): void {
    this.span.updateName(name);
  }

  setAttribute(key: string, value: string | number | boolean): void {
    this.span.setAttribute(key, value);
  }

  fail(errorType: string): void {
    this.span.setAttribute('error.type', errorType);
    this.span.setStatus({ code: 'error' });
  }
}
