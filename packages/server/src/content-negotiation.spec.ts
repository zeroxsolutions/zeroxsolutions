import { createRoute, OpenAPIHono, z, type RouteConfig } from '@hono/zod-openapi';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { errorResponse, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { jsonApiContentNegotiation, NEGOTIATION_RESPONSES } from './content-negotiation.js';

function appWithNegotiation(): Hono {
  const app = new Hono();
  app.use('*', jsonApiContentNegotiation({ namespace: 'test' }));
  app.get('/', (c) => c.json({ ok: true }));
  app.post('/', (c) => c.json({ ok: true }));
  app.onError((err, c) => {
    const status = err instanceof JsonApiError ? err.status : 500;
    return c.json({ error: err.message }, status as ContentfulStatusCode);
  });
  return app;
}

/** A write, so the request carries a body and the gate reads its `Content-Type`. */
function write(contentType: string): Request {
  return new Request('http://negotiation.test/', { method: 'POST', body: '{}', headers: { 'Content-Type': contentType } });
}

describe('jsonApiContentNegotiation', () => {
  it('passes a clean JSON:API request and stamps the response media type', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: JSON_API_MEDIA_TYPE } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain(JSON_API_MEDIA_TYPE);
  });

  it('415 when a write carries a Content-Type parameter this surface disallows', async () => {
    const res = await appWithNegotiation().request(write(`${JSON_API_MEDIA_TYPE}; charset=utf-8`));
    expect(res.status).toBe(415);
  });

  it('415 when a write names another media type', async () => {
    const res = await appWithNegotiation().request(write('application/json'));
    expect(res.status).toBe(415);
  });

  it('reads no Content-Type off a bodyless request, so a blanket client default costs a read nothing', async () => {
    const res = await appWithNegotiation().request('/', { headers: { 'Content-Type': 'application/json' } });
    expect(res.status).toBe(200);
  });

  it('406 when every Accept JSON:API media type carries a disallowed parameter', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(406);
  });

  it('406 when no Accept member names a range this surface answers', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: 'text/html' } });
    expect(res.status).toBe(406);
  });

  it('allows the ext/profile parameters', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"` },
    });
    expect(res.status).toBe(200);
  });
});

describe('NEGOTIATION_RESPONSES', () => {
  it('declares exactly the statuses the gate answers', async () => {
    const app = appWithNegotiation();
    const answered = [
      (await app.request('/', { headers: { Accept: 'text/html' } })).status,
      (await app.request(write('application/json'))).status,
    ];

    expect(answered.map(String)).toEqual(Object.keys(NEGOTIATION_RESPONSES));
  });

  it('spreads into a route the document then publishes, beside a Retry-After refusal', () => {
    // This workspace resolves `response`'s zod to 4.3.6 and `@hono/zod-openapi`'s to 4.4.3, so the two
    // `ZodObject` types disagree here; a consumer on one zod compiles the same spread without the cast.
    const refusals = {
      ...NEGOTIATION_RESPONSES,
      429: errorResponse('Over the ceiling', { retryAfterSeconds: 10 }),
    } as unknown as RouteConfig['responses'];
    const route = createRoute({
      method: 'get',
      path: '/things',
      responses: {
        200: { description: 'The things', content: { 'application/json': { schema: z.object({ ok: z.boolean() }) } } },
        ...refusals,
      },
    });
    const app = new OpenAPIHono().openapi(route, (c) => c.json({ ok: true }, 200));

    const operation = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'test', version: '1' } }).paths?.[
      '/things'
    ]?.get;

    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '406', '415', '429']);
    expect(operation?.responses?.['429']).toMatchObject({
      headers: {
        'Retry-After': {
          description: 'Seconds to wait before calling again: 10',
          required: true,
          schema: { type: 'integer', minimum: 1 },
        },
      },
    });
  });
});
