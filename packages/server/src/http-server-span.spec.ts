import type { ISpan } from '@zeroxsolutions/telemetry';
import { recordHttpServerSpan } from './http-server-span.js';

/** A span that keeps its name, every attribute and the error type it was failed with. */
class RecordingSpan implements ISpan {
  readonly attributes: Record<string, string | number | boolean> = {};
  name: string | undefined;
  failure: string | undefined;

  rename(name: string): void {
    this.name = name;
  }

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes[key] = value;
  }

  fail(errorType: string): void {
    this.failure = errorType;
  }
}

describe('recordHttpServerSpan', () => {
  it('names the span by method and route template and sets http.route', () => {
    const span = new RecordingSpan();
    recordHttpServerSpan(span, { method: 'GET', route: '/games/:gameId', status: 200 });
    expect(span.name).toBe('GET /games/:gameId');
    expect(span.attributes).toEqual({ 'http.route': '/games/:gameId' });
    expect(span.failure).toBeUndefined();
  });

  it('names the span by the method alone where no route matched', () => {
    const span = new RecordingSpan();
    recordHttpServerSpan(span, { method: 'GET', status: 404 });
    expect(span.name).toBe('GET');
    expect(span.attributes).toEqual({});
  });

  it('fails a 5xx with its status as the error type', () => {
    const span = new RecordingSpan();
    recordHttpServerSpan(span, { method: 'POST', route: '/plays', status: 503 });
    expect(span.failure).toBe('503');
  });

  it('leaves a 4xx unfailed', () => {
    const span = new RecordingSpan();
    recordHttpServerSpan(span, { method: 'POST', route: '/plays', status: 422 });
    expect(span.failure).toBeUndefined();
  });
});
