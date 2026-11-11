import { OpenAPIHono } from '@hono/zod-openapi';
import { createErrorHandler } from './error-handler.js';
import { jsonApiNotFound } from './not-found.js';

const errorHandlerOptions = { namespace: 'test', category: ['test'], authenticationChallenge: 'Session realm="test"' };

function appServing(paths: Record<string, 'get' | 'post' | 'delete'>): OpenAPIHono {
  const app = new OpenAPIHono();
  app.use('*', async (_c, next) => next());
  for (const [path, method] of Object.entries(paths)) app.on(method.toUpperCase(), path, (c) => c.body(null, 204));
  app.onError(createErrorHandler(errorHandlerOptions));
  app.notFound(jsonApiNotFound({ namespace: 'test', routes: app.routes }));
  return app;
}

interface AnsweredError {
  status?: string;
  code?: string;
  source?: { pointer?: string };
}

async function firstError(res: Response): Promise<AnsweredError | undefined> {
  return ((await res.json()) as { errors: AnsweredError[] }).errors[0];
}

describe('jsonApiNotFound', () => {
  it('answers a path no route serves 404', async () => {
    const res = await appServing({}).request('/nowhere');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('application/vnd.api+json');
    expect(await firstError(res)).toMatchObject({ status: '404', code: 'test.not_found' });
  });

  it('answers a PATCH to a path served for another method 403', async () => {
    const res = await appServing({ '/things/:id': 'get' }).request('/things/1', { method: 'PATCH' });
    expect(res.status).toBe(403);
    expect(await firstError(res)).toMatchObject({
      status: '403',
      code: 'test.request_forbidden',
      source: { pointer: '/data' },
    });
  });

  it.each([
    ['a DELETE to a path served only for GET', '/things/1', 'DELETE'],
    ['a PATCH with a trailing slash the router does not serve', '/things/1/', 'PATCH'],
    ['a PATCH to a path only middleware covers', '/elsewhere', 'PATCH'],
  ])('keeps 404 for %s', async (_name, path, method) => {
    const res = await appServing({ '/things/:id': 'get' }).request(path, { method });
    expect(res.status).toBe(404);
  });

  it('answers a PATCH 404 when it is given no routes', async () => {
    const app = new OpenAPIHono();
    app.get('/things/:id', (c) => c.body(null, 204));
    app.onError(createErrorHandler(errorHandlerOptions));
    app.notFound(jsonApiNotFound({ namespace: 'test' }));
    expect((await app.request('/things/1', { method: 'PATCH' })).status).toBe(404);
  });
});
