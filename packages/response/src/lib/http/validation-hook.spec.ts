import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { createValidationHook } from './validation-hook.js';

const ORG_ID = '0199b3f4-6a1e-7c3b-9d21-8f5a4c2e7b10';

const createClassRoute = createRoute({
  method: 'post',
  path: '/orgs/{orgId}/classes',
  request: {
    params: z.object({ orgId: z.uuid() }),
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

const app = new OpenAPIHono({ defaultHook: createValidationHook() })
  .openapi(createClassRoute, (c) => c.json({}, 201))
  .openapi(bookWindowRoute, (c) => c.json({}, 201));

function post(path: string, json: unknown): Response | Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(json),
  });
}

describe('createValidationHook', () => {
  it('answers a rejected body 422, naming every offending member and not just the first', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes`, { name: '', gradeLevel: 47 });

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      code: 'unprocessable_entity',
      message: 'Request body is invalid',
      fields: [
        { path: 'name', message: expect.any(String) },
        { path: 'gradeLevel', message: expect.any(String) },
      ],
    });
  });

  it('answers a rejected path param 400, since the request never reached a body to reject', async () => {
    const res = await post('/orgs/not-a-uuid/classes', { name: 'Maths 6A', gradeLevel: 6 });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 'bad_request',
      message: 'Request parameters are invalid',
      fields: [{ path: 'orgId', message: expect.any(String) }],
    });
  });

  it('names the slot when a whole-object rule fails, rather than an empty path', async () => {
    const res = await post('/windows', { start: '09:00', end: '08:00' });

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      code: 'unprocessable_entity',
      message: 'Request body is invalid',
      fields: [{ path: 'json', message: 'end must follow start' }],
    });
  });

  it('lets a valid request through untouched', async () => {
    const res = await post(`/orgs/${ORG_ID}/classes`, { name: 'Maths 6A', gradeLevel: 6 });

    expect(res.status).toBe(201);
  });
});
