/// <reference types="@cloudflare/workers-types" />
import type { ISpan } from '../span/port.js';
import { untracedSpan } from '../span/untraced-span.js';
import { CloudflareSpan, type WorkersSpan } from './cloudflare-span.js';

declare const tracing: Tracing;

/** The part of a Workers `Span` the adapter calls, keeping what each call was given. */
class RecordingWorkersSpan implements WorkersSpan {
  readonly attributes: Record<string, string | number | boolean> = {};
  name: string | undefined;
  status: TracingSpanStatus | undefined;

  updateName(name: string): void {
    this.name = name;
  }

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes[key] = value;
  }

  setStatus(status: TracingSpanStatus): void {
    this.status = status;
  }
}

function recordingWorkersSpan(): RecordingWorkersSpan {
  return new RecordingWorkersSpan();
}

describe('CloudflareSpan', () => {
  it("fails the span with the runtime's own 'error' status and error.type", () => {
    const workers = recordingWorkersSpan();

    new CloudflareSpan(workers).fail('QuotaExceeded');

    expect(workers.status).toEqual({ code: 'error' });
    expect(workers.attributes).toEqual({ 'error.type': 'QuotaExceeded' });
  });

  it('renames the span and writes its attributes', () => {
    const workers = recordingWorkersSpan();
    const span = new CloudflareSpan(workers);

    span.rename('GET /v1/cards/:cardId');
    span.setAttribute('http.route', '/v1/cards/:cardId');

    expect(workers.name).toBe('GET /v1/cards/:cardId');
    expect(workers.attributes).toEqual({ 'http.route': '/v1/cards/:cardId' });
    expect(workers.status).toBeUndefined();
  });

  it('answers the untraced span where the runtime has no active span', () => {
    expect(CloudflareSpan.from(undefined)).toBe(untracedSpan);
  });

  it("takes what the Workers runtime's tracing hands out (compile-time only)", () => {
    const active = (): ISpan => CloudflareSpan.from(tracing.getActiveSpan());
    const entered = <T>(name: string, callback: (span: ISpan) => T): T =>
      tracing.enterSpan(name, (span) => callback(new CloudflareSpan(span)));

    expectTypeOf(active).returns.toEqualTypeOf<ISpan>();
    expectTypeOf(entered).toBeFunction();
  });
});
