import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { toRequestDocument } from '@zeroxsolutions/jsonapi/client';
import {
  errorResponse,
  JSON_API_MEDIA_TYPE,
  jsonApiResource,
  readRequestDocument,
  requestDocumentSchema,
  toOne,
} from '@zeroxsolutions/response';
import { createErrorHandler } from './error-handler.js';
import { createValidationHook } from './validation-hook.js';

const placeResource = jsonApiResource('places', z.object({ name: z.string() }));
const itemResource = jsonApiResource(
  'items',
  z.object({
    startsAt: z.iso.datetime(),
    durationMinutes: z.number().int().positive().optional(),
    note: z.string().optional(),
  }),
  {
    relationships: {
      place: toOne(
        () => placeResource,
        (row) => row['place'],
      ),
    },
  },
);

const createItemDocument = requestDocumentSchema(itemResource, 'create', {
  attributes: ['startsAt', 'durationMinutes'],
  relationships: ['place'],
});
const updateItemDocument = requestDocumentSchema(itemResource, 'update', {
  attributes: ['startsAt', 'durationMinutes'],
});

/** What the handler read, answered back so a spec can see it. */
const readSchema = z.object({
  attributes: z.record(z.string(), z.unknown()),
  relationships: z.record(z.string(), z.unknown()),
});
const refusals = {
  403: errorResponse('A member this route does not write'),
  409: errorResponse('A type or id other than this endpoint names'),
  422: errorResponse('A member that fails its schema'),
};

const createItemRoute = createRoute({
  method: 'post',
  path: '/items',
  request: { body: { required: true, content: { [JSON_API_MEDIA_TYPE]: { schema: createItemDocument } } } },
  responses: {
    200: { description: 'What the handler read', content: { 'application/json': { schema: readSchema } } },
    ...refusals,
  },
});
const updateItemRoute = createRoute({
  method: 'patch',
  path: '/items/{itemId}',
  request: {
    params: z.object({ itemId: z.string() }),
    body: { required: true, content: { [JSON_API_MEDIA_TYPE]: { schema: updateItemDocument } } },
  },
  responses: {
    200: { description: 'What the handler read', content: { 'application/json': { schema: readSchema } } },
    ...refusals,
  },
});

const app = new OpenAPIHono({ defaultHook: createValidationHook({ namespace: 'test' }) })
  .openapi(createItemRoute, (c) => c.json(readRequestDocument(c.req.valid('json')), 200))
  .openapi(updateItemRoute, (c) =>
    c.json(readRequestDocument(c.req.valid('json'), { id: c.req.param('itemId') }), 200),
  );
app.onError(createErrorHandler({ namespace: 'test', category: ['test', 'http'], authenticationChallenge: 'Session' }));

const send = (method: string, path: string, body: unknown): Promise<Response> =>
  Promise.resolve(
    app.request(path, { method, headers: { 'Content-Type': JSON_API_MEDIA_TYPE }, body: JSON.stringify(body) }),
  );

const START = '2026-10-01T09:00:00Z';
const PLACE = { data: { type: 'places', id: 'p1' } };

describe('a request document on a route', () => {
  it('hands the handler the attributes and the relationship ids', async () => {
    const res = await send('POST', '/items', {
      data: { type: 'items', attributes: { startsAt: START }, relationships: { place: PLACE } },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ attributes: { startsAt: START }, relationships: { place: 'p1' } });
  });

  it('answers another type 409, naming /data/type', async () => {
    const res = await send('POST', '/items', { data: { type: 'trips', attributes: { startsAt: START } } });

    expect(res.status).toBe(409);
    const conflict = (await res.json()) as {
      errors: { status?: string; code?: string; source?: { pointer?: string } }[];
    };
    expect(conflict.errors[0]).toMatchObject({
      status: '409',
      code: 'test.request_conflict',
      source: { pointer: '/data/type' },
    });
  });

  it('answers a client-generated id on a create 403, naming /data/id', async () => {
    const res = await send('POST', '/items', {
      data: { type: 'items', id: 'i1', attributes: { startsAt: START }, relationships: { place: PLACE } },
    });

    expect(res.status).toBe(403);
    const forbidden = (await res.json()) as { errors: { code?: string; source?: { pointer?: string } }[] };
    expect(forbidden.errors[0]).toMatchObject({
      code: 'test.request_forbidden',
      source: { pointer: '/data/id' },
    });
  });

  it('answers an attribute the route does not write 403, naming it', async () => {
    const res = await send('POST', '/items', {
      data: { type: 'items', attributes: { startsAt: START, note: 'n' }, relationships: { place: PLACE } },
    });

    expect(res.status).toBe(403);
    const forbidden = (await res.json()) as { errors: { source?: { pointer?: string } }[] };
    expect(forbidden.errors[0]).toMatchObject({ source: { pointer: '/data/attributes/note' } });
  });

  it('answers a member that fails its schema 422, pointing at it under data.attributes', async () => {
    const res = await send('POST', '/items', {
      data: { type: 'items', attributes: { startsAt: 'nine' }, relationships: { place: PLACE } },
    });

    expect(res.status).toBe(422);
    const invalid = (await res.json()) as { errors: { code?: string; source?: { pointer?: string } }[] };
    expect(invalid.errors[0]).toMatchObject({
      code: 'test.unprocessable_entity',
      source: { pointer: '/data/attributes/startsAt' },
    });
  });

  it('answers a PATCH naming another id than its URL 409, naming /data/id', async () => {
    const res = await send('PATCH', '/items/i1', {
      data: { type: 'items', id: 'i2', attributes: { startsAt: START } },
    });

    expect(res.status).toBe(409);
    const conflict = (await res.json()) as { errors: { code?: string; source?: { pointer?: string } }[] };
    expect(conflict.errors[0]).toMatchObject({
      code: 'test.request_conflict',
      source: { pointer: '/data/id' },
    });
  });

  it('reads a PATCH naming only its id as no change', async () => {
    const res = await send('PATCH', '/items/i1', { data: { type: 'items', id: 'i1' } });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ attributes: {}, relationships: {} });
  });

  it('publishes the request document in the OpenAPI document', () => {
    const doc = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'test', version: '1' } });
    const body = doc.paths?.['/items']?.post?.requestBody as {
      content: Record<
        string,
        { schema: { properties: { data: { properties: Record<string, unknown>; additionalProperties: unknown } } } }
      >;
    };
    const data = body.content[JSON_API_MEDIA_TYPE].schema.properties.data;

    expect(Object.keys(data.properties)).toEqual(['type', 'lid', 'attributes', 'relationships', 'meta', 'links']);
    // zod-to-openapi renders a `.strict()` object's refusal of an undeclared member as `additionalProperties: false`.
    expect(data.additionalProperties).toBe(false);
  });

  it('takes the create the client builds, typed against the declared body', async () => {
    const body: z.input<typeof createItemDocument> = toRequestDocument('items', {
      attributes: { startsAt: START },
      relationships: { place: { type: 'places', id: 'p1' } },
    });

    expect((await send('POST', '/items', body)).status).toBe(200);
  });

  it('takes the update the client builds, typed against the declared body', async () => {
    const body: z.input<typeof updateItemDocument> = toRequestDocument('items', {
      id: 'i1',
      attributes: { durationMinutes: 30 },
    });

    expect((await send('PATCH', '/items/i1', body)).status).toBe(200);
  });

  it('refuses at compile time an update the client built with no id', () => {
    // @ts-expect-error - an update's declared body names its id
    const body: z.input<typeof updateItemDocument> = toRequestDocument('items', {
      attributes: { durationMinutes: 30 },
    });

    void body;
    expect(true).toBe(true);
  });
});

describe("an update's attributes in the OpenAPI document", () => {
  const noteResource = jsonApiResource(
    'notes',
    z.object({
      title: z.string().optional().openapi({ description: 'What the note is called', example: 'Hue' }),
      body: z.string().optional().describe('What the note says'),
      place: z.string().optional().openapi('NotePlace'),
      tone: z.string().default('plain').describe('How the note reads'),
      colour: z.string().default('grey').openapi({ description: 'How the note is shown' }),
    }),
  );
  const updateNoteRoute = createRoute({
    method: 'patch',
    path: '/notes/{noteId}',
    request: {
      params: z.object({ noteId: z.string() }),
      body: {
        required: true,
        content: {
          [JSON_API_MEDIA_TYPE]: {
            schema: requestDocumentSchema(noteResource, 'update', {
              attributes: ['title', 'body', 'place', 'tone', 'colour'],
            }),
          },
        },
      },
    },
    responses: { 200: { description: 'What the handler read' } },
  });
  const doc = new OpenAPIHono()
    .openapi(updateNoteRoute, (c) => c.body(null, 200))
    .getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'test', version: '1' } });
  const body = doc.paths?.['/notes/{noteId}']?.patch?.requestBody as {
    content: Record<
      string,
      { schema: { properties: { data: { properties: { attributes: { properties: Record<string, unknown> } } } } } }
    >;
  };
  const attributes = body.content[JSON_API_MEDIA_TYPE].schema.properties.data.properties.attributes.properties;

  it('keeps the description and example set with openapi on an optional attribute', () => {
    expect(attributes['title']).toEqual({ type: 'string', description: 'What the note is called', example: 'Hue' });
  });

  it('keeps the description set with describe on an optional attribute', () => {
    expect(attributes['body']).toEqual({ type: 'string', description: 'What the note says' });
  });

  it('keeps the reference of an optional attribute registered under its own name', () => {
    expect(attributes['place']).toEqual({ $ref: '#/components/schemas/NotePlace' });
    expect(doc.components?.schemas?.['NotePlace']).toEqual({ type: 'string' });
  });

  it('keeps the description set with describe on a defaulted attribute, and names no default', () => {
    expect(attributes['tone']).toEqual({ type: 'string', description: 'How the note reads' });
  });

  it('drops what openapi set on the default itself, which only zod-to-openapi can read', () => {
    expect(attributes['colour']).toEqual({ type: 'string' });
  });
});
