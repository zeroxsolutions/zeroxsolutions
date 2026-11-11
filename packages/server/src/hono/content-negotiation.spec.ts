import { createRoute, OpenAPIHono, z, type RouteConfig } from '@hono/zod-openapi';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { createdResponse, errorResponse, JsonApiError, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { jsonApiContentNegotiation, NEGOTIATION_RESPONSES } from './content-negotiation.js';

function appWithNegotiation(): Hono {
  const app = new Hono();
  app.use('*', jsonApiContentNegotiation({ namespace: 'test' }));
  app.get('/', (c) => c.json({ ok: true }));
  app.post('/', (c) => c.json({ ok: true }));
  app.get('/text', (c) => c.text('hi'));
  app.delete('/', (c) => c.body(null, 204));
  app.post('/created', (c) => c.json(...createdResponse({ data: { type: 't', id: '1' } }, '/t/1')));
  app.onError((err, c) => {
    const status = err instanceof JsonApiError ? err.status : 500;
    return c.json({ error: err.message }, status as ContentfulStatusCode);
  });
  return app;
}

/** A write, whose `Content-Type` describes the body it carries. */
function write(contentType: string): Request {
  return new Request('http://negotiation.test/', {
    method: 'POST',
    body: '{}',
    headers: { 'Content-Type': contentType },
  });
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

  it('passes a write naming another media type, which the standard sets no rule for', async () => {
    const res = await appWithNegotiation().request(write('application/json'));
    expect(res.status).toBe(200);
  });

  it('415 when a bodyless request carries a Content-Type parameter this surface disallows', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { 'Content-Type': `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(415);
  });

  it('passes a POST with an empty body and no Content-Type, as workerd hands every bodyless POST', async () => {
    const res = await appWithNegotiation().request(
      new Request('http://negotiation.test/', { method: 'POST', body: new Uint8Array(0) }),
    );
    expect(res.status).toBe(200);
  });

  it('406 when every Accept JSON:API media type carries a disallowed parameter', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(406);
  });

  it('passes an Accept naming no JSON:API media type, which the standard sets no rule for', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: 'text/html' } });
    expect(res.status).toBe(200);
  });

  it('allows the ext/profile parameters', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"` },
    });
    expect(res.status).toBe(200);
  });

  it('names Accept in Vary, because the answer depends on it', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: JSON_API_MEDIA_TYPE } });
    expect(res.headers.get('Vary')).toBe('Accept');
  });

  it('names Accept in Vary on a refusal too', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(406);
    expect(res.headers.get('Vary')).toBe('Accept');
  });

  it('keeps a Vary the route set, beside Accept', async () => {
    const app = new Hono();
    app.use('*', jsonApiContentNegotiation({ namespace: 'test' }));
    app.get('/', (c) => {
      c.header('Vary', 'Accept-Language', { append: true });
      return c.json({ ok: true });
    });
    const res = await app.request('/');
    expect(res.headers.get('Vary')).toBe('Accept, Accept-Language');
  });

  it('keeps a text body its own Content-Type', async () => {
    const res = await appWithNegotiation().request('/text');
    expect(res.headers.get('Content-Type')).toContain('text/plain');
  });

  it('labels no 204', async () => {
    const res = await appWithNegotiation().request('/', { method: 'DELETE' });
    expect(res.headers.get('Content-Type')).toBeNull();
  });

  it('relabels the application/json that c.json writes', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: JSON_API_MEDIA_TYPE } });
    expect(res.headers.get('Content-Type')).toBe(JSON_API_MEDIA_TYPE);
  });

  it('passes a body sent with no Content-Type, which the standard sets no rule for', async () => {
    // A string body picks up a platform default (`text/plain;charset=UTF-8` here); bytes get none, which is
    // the case this asserts - a write whose author sent no Content-Type header at all.
    const res = await appWithNegotiation().request(
      new Request('http://negotiation.test/', { method: 'POST', body: new Uint8Array([123, 125]) }),
    );
    expect(res.status).toBe(200);
  });

  it('answers a created resource 201 with its Location', async () => {
    const res = await appWithNegotiation().request('/created', {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': JSON_API_MEDIA_TYPE },
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('Location')).toBe('/t/1');
  });
});

describe('NEGOTIATION_RESPONSES', () => {
  it('declares exactly the statuses the gate answers', async () => {
    const app = appWithNegotiation();
    const answered = [
      (await app.request('/', { headers: { Accept: `${JSON_API_MEDIA_TYPE}; charset=utf-8` } })).status,
      (await app.request(write(`${JSON_API_MEDIA_TYPE}; charset=utf-8`))).status,
    ];

    expect(answered.map(String)).toEqual(Object.keys(NEGOTIATION_RESPONSES));
  });

  it('spreads into a route the document then publishes, beside a Retry-After refusal', () => {
    // The headers carry no zod type, so they are held to the route's own header type uncast: a
    // `RetryAfterHeader` no `ResponseConfig` accepts fails `typecheck` here.
    type DeclaredResponse = Exclude<RouteConfig['responses'][string], { $ref: string }>;
    const headers: DeclaredResponse['headers'] = errorResponse('Over the ceiling', { retryAfterSeconds: 10 }).headers;
    // `response` and `@hono/zod-openapi` resolve different zod copies in this workspace, so their
    // `ZodObject`s disagree; a consumer on one zod compiles the same spread without the cast.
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
    // The document publishes the header exactly as `errorResponse` declared it.
    expect(operation?.responses?.['429']).toMatchObject({ headers });
  });
});
