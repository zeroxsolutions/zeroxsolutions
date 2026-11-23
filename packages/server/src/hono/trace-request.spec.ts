import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ISpan } from '@zeroxsolutions/telemetry';
import { traceRequest } from './trace-request.js';

type Call = readonly [string, ...unknown[]];

function recordingSpan(): { span: ISpan; calls: Call[] } {
  const calls: Call[] = [];
  const span: ISpan = {
    rename: (name) => void calls.push(['rename', name]),
    setAttribute: (key, value) => void calls.push(['setAttribute', key, value]),
    fail: (errorType) => void calls.push(['fail', errorType]),
  };
  return { span, calls };
}

function appTraced(span: ISpan): Hono {
  const api = new Hono();
  api.get('/v1/games/:gameId', (c) => c.text('game'));
  api.get('/v1/:any/:thing', (c) => c.text('any'));
  api.get('/v1/boom', () => {
    throw new Error('boom');
  });
  api.get('/v1/missing', () => {
    throw new HTTPException(404);
  });
  const app = new Hono();
  app.use('*', traceRequest({ activeSpan: () => span }));
  app.route('/', api);
  app.onError((error, c) => c.text('failed', error instanceof HTTPException ? error.status : 500));
  return app;
}

describe('traceRequest', () => {
  it('names the span by method and route template', async () => {
    const { span, calls } = recordingSpan();
    await appTraced(span).request('/v1/games/g_1');
    expect(calls).toEqual([
      ['rename', 'GET /v1/games/:gameId'],
      ['setAttribute', 'http.route', '/v1/games/:gameId'],
    ]);
  });

  it('names the route that answered where two routes match', async () => {
    const { span, calls } = recordingSpan();
    await appTraced(span).request('/v1/games/g_1');
    expect(calls[0]).toEqual(['rename', 'GET /v1/games/:gameId']);
  });

  it('names the route a middleware refused before it answered', async () => {
    const { span, calls } = recordingSpan();
    const app = new Hono();
    app.use('*', traceRequest({ activeSpan: () => span }));
    app.use('/v1/*', async (c) => c.text('unauthenticated', 401));
    app.get('/v1/private/:id', (c) => c.text('private'));
    const res = await app.request('/v1/private/p_1');
    expect(res.status).toBe(401);
    expect(calls).toEqual([
      ['rename', 'GET /v1/private/:id'],
      ['setAttribute', 'http.route', '/v1/private/:id'],
    ]);
  });

  it('names the route a middleware threw before, as a 500', async () => {
    const { span, calls } = recordingSpan();
    const app = new Hono();
    app.use('*', traceRequest({ activeSpan: () => span }));
    app.use('/v1/*', async () => {
      throw new Error('boom');
    });
    app.get('/v1/private/:id', (c) => c.text('private'));
    app.onError((_error, c) => c.text('failed', 500));
    const res = await app.request('/v1/private/p_1');
    expect(res.status).toBe(500);
    expect(calls).toContainEqual(['rename', 'GET /v1/private/:id']);
    expect(calls).toContainEqual(['setAttribute', 'http.route', '/v1/private/:id']);
    expect(calls).toContainEqual(['fail', '500']);
  });

  it('fails a 5xx answer with its status as the error type', async () => {
    const { span, calls } = recordingSpan();
    await appTraced(span).request('/v1/boom');
    expect(calls).toContainEqual(['fail', '500']);
  });

  it('does not fail a 4xx answer', async () => {
    const { span, calls } = recordingSpan();
    const res = await appTraced(span).request('/v1/missing');
    expect(res.status).toBe(404);
    expect(calls.map(([method]) => method)).toEqual(['rename', 'setAttribute']);
  });

  it('names the span by the method alone where no route matched', async () => {
    const { span, calls } = recordingSpan();
    await appTraced(span).request('/nope');
    expect(calls).toEqual([['rename', 'GET']]);
  });
});
