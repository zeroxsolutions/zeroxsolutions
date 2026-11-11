import { recordHttpServerSpan, type RequestSpan } from './http-server-span.js';

interface RecordedSpan extends RequestSpan {
  name?: string;
  attributes: Record<string, string>;
  status?: { code: 'error' };
}

function recordingSpan(): RecordedSpan {
  const span: RecordedSpan = {
    attributes: {},
    updateName: (name) => (span.name = name),
    setAttribute: (key, value) => (span.attributes[key] = value),
    setStatus: (status) => (span.status = status),
  };
  return span;
}

describe('recordHttpServerSpan', () => {
  it('names the span by method and route template and sets http.route', () => {
    const span = recordingSpan();
    recordHttpServerSpan(span, { method: 'GET', route: '/games/:gameId', status: 200 });
    expect(span.name).toBe('GET /games/:gameId');
    expect(span.attributes).toEqual({ 'http.route': '/games/:gameId' });
    expect(span.status).toBeUndefined();
  });

  it('names the span by the method alone where no route matched', () => {
    const span = recordingSpan();
    recordHttpServerSpan(span, { method: 'GET', status: 404 });
    expect(span.name).toBe('GET');
    expect(span.attributes).toEqual({});
  });

  it('marks a 5xx as an error with its status as error.type', () => {
    const span = recordingSpan();
    recordHttpServerSpan(span, { method: 'POST', route: '/plays', status: 503 });
    expect(span.attributes['error.type']).toBe('503');
    expect(span.status).toEqual({ code: 'error' });
  });

  it('leaves a 4xx unset', () => {
    const span = recordingSpan();
    recordHttpServerSpan(span, { method: 'POST', route: '/plays', status: 422 });
    expect(span.status).toBeUndefined();
    expect(span.attributes['error.type']).toBeUndefined();
  });
});
