import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { createErrorHandler } from './error-handler.js';
import { createValidationHook } from './validation-hook.js';

const ORG_ID = '0199b3f4-6a1e-7c3b-9d21-8f5a4c2e7b10';

const createClassRoute = createRoute({
  method: 'post',
  path: '/orgs/{orgId}/classes',
  request: {
    params: z.object({ orgId: z.uuid() }),
    query: z.object({ page: z.coerce.number().int().min(1).optional() }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ name: z.string().min(1), gradeLevel: z.number().int().min(1).max(12) }),
        },
      },
    },
  },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: z.object({}) } } },
  },
});

const bookWindowRoute = createRoute({
  method: 'post',
  path: '/windows',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({ start: z.string(), end: z.string() })
            .refine((w) => w.end > w.start, { message: 'end must follow start' }),
        },
      },
    },
  },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: z.object({}) } } },
  },
});

const app = new OpenAPIHono({ defaultHook: createValidationHook({ namespace: 'test' }) })
  .openapi(createClassRoute, (c) => c.json({}, 201))
  .openapi(bookWindowRoute, (c) => c.json({}, 201));
app.onError(
  createErrorHandler({
    namespace: 'test',
    category: ['test', 'http'],
    authenticationChallenge: 'Bearer',
    requestId: () => 'request-1',
  }),
);

function post(path: string, json: unknown): Response | Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(json),
  });
}

describe('createValidationHook', () => {
  it('reaches the app error handler, which stamps the request id on each error object', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes`, { name: '', gradeLevel: 47 });

    const doc = (await res.json()) as { errors: { id?: string }[] };
    expect(doc.errors.map((error) => error.id)).toStrictEqual(['request-1', 'request-1']);
  });

  it('answers a rejected body 422 as an errors document, one object per offending member', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes`, { name: '', gradeLevel: 47 });

    expect(res.status).toBe(422);
    expect(res.headers.get('Content-Type')).toBe('application/vnd.api+json');
    const doc = (await res.json()) as { errors: { source?: { pointer?: string } }[] };
    expect(doc.errors).toHaveLength(2);
    expect(doc.errors[0]).toMatchObject({
      status: '422',
      code: 'test.unprocessable_entity',
      title: 'Unprocessable Entity',
      source: { pointer: '/name' },
    });
    expect(doc.errors[1].source).toEqual({ pointer: '/gradeLevel' });
  });

  it('answers a rejected query 400 and names it `parameter`, which is what the spec calls a query slot', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes?page=0`, { name: 'Maths 6A', gradeLevel: 6 });

    expect(res.status).toBe(400);
    const doc = (await res.json()) as { errors: { source?: { parameter?: string } }[] };
    expect(doc.errors[0]).toMatchObject({ status: '400', code: 'test.bad_request', source: { parameter: 'page' } });
  });

  it('puts a rejected path param in `meta`, no spec member meaning a path segment', async () => {
    const res = await post('/orgs/not-a-uuid/classes', { name: 'Maths 6A', gradeLevel: 6 });

    expect(res.status).toBe(400);
    const doc = (await res.json()) as { errors: { source?: unknown; meta?: unknown }[] };
    expect(doc.errors[0]).toMatchObject({ meta: { target: 'param', path: 'orgId' } });
    expect(doc.errors[0].source).toBeUndefined();
  });

  it('names the slot when a whole-object rule fails, rather than an empty pointer', async () => {
    const res = await post('/windows', { start: '09:00', end: '08:00' });

    expect(res.status).toBe(422);
    const doc = (await res.json()) as { errors: { detail?: string; source?: { pointer?: string } }[] };
    expect(doc.errors[0]).toMatchObject({ detail: 'end must follow start', source: { pointer: '/json' } });
  });

  it('lets a valid request through untouched', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes`, { name: 'Maths 6A', gradeLevel: 6 });

    expect(res.status).toBe(201);
  });
});
