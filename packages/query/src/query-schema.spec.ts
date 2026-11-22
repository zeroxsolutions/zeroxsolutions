import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import type { ClientCollectionQuery } from './client-query.js';
import { permitsFor } from './permits-for.js';
import { QueryNotPermitted } from './query-error.js';
import { type CollectionQueryPermits, type DeclaredFilter, type ResourceQueryPermits } from './query-permits.js';
import { collectionQuerySchema, resourceQuerySchema } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

const links = permitsFor(z.object({ name: z.string(), price: z.number() }));
const PERMITS = {
  maxLimit: 50,
  sortable: ['name', 'createdAt'],
  filterable: {
    ...links.filter('name', ['equals', 'contains']),
    ...links.filter('price', ['gt', 'between']),
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
} as const satisfies CollectionQueryPermits;

/** What a document generator sees - the shape a route hands `request.query`. */
const documented = (
  permits: CollectionQueryPermits & { filterable?: Readonly<Record<string, DeclaredFilter | undefined>> },
): { properties: Record<string, { description?: string; items?: { enum?: string[] } }> } =>
  z.toJSONSchema(collectionQuerySchema(permits), { io: 'input' }) as {
    properties: Record<string, { description?: string; items?: { enum?: string[] } }>;
  };

describe('collectionQuerySchema', () => {
  it('declares a parameter per permitted family, naming what each permits', () => {
    const { properties } = documented(PERMITS);

    expect(Object.keys(properties).sort()).toEqual([
      'fields[links]',
      'filter',
      'filter[name]',
      'include',
      'page[limit]',
      'page[offset]',
      'sort',
    ]);
    expect(properties['page[limit]']?.description).toContain('1-50');
    expect(properties['sort']?.items?.enum).toEqual(['name', '-name', 'createdAt', '-createdAt']);
    expect(properties['filter']?.description).toContain('`price` (gt, between)');
    expect(properties['fields[links]']?.items?.enum).toEqual(['shortUrl', 'createdAt']);
    expect(properties['include']?.items?.enum).toEqual(['owner']);
  });

  it('advertises no family the permit-list omits', () => {
    // The inversion reaches the document too: an endpoint permitting no sorting must not advertise a `sort` it refuses.
    expect(Object.keys(documented({}).properties)).toEqual(['page[offset]', 'page[limit]']);
  });

  it('reads back what `renderCollectionQuery` wrote, positional filter labels included', () => {
    // The one that decides the shape: a strict input object drops the filter family silently, and that is every row.
    const query: ClientCollectionQuery<typeof PERMITS> = {
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [{ field: 'price', operator: 'gt', value: 10 }],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    };
    const rendered = renderCollectionQuery<typeof PERMITS>(query);

    expect(Object.keys(rendered)).toContain('filter[f0][condition][path]');
    expect(collectionQuerySchema(PERMITS).parse(rendered)).toEqual(query);
  });

  it('reads a query a QUERY request sent as a form-urlencoded body, as decoded by the route', async () => {
    const query: ClientCollectionQuery<typeof PERMITS> = {
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [
        { field: 'name', operator: 'contains', value: 'a&b=c+d %e' },
        { field: 'price', operator: 'between', value: { from: 1, to: 9 } },
      ],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    };
    const app = new OpenAPIHono().on('QUERY', '/v1/links', async (c) => {
      const body = await c.req.parseBody();
      return c.json(collectionQuerySchema(PERMITS).parse(body));
    });

    const response = await app.request('/v1/links', {
      method: 'QUERY',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(renderCollectionQuery<typeof PERMITS>(query)).toString(),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(query);
  });

  it('hands the guard a typed shorthand value as the text it came as', () => {
    // A parameter typed by its attribute reads the value first: a piped number type then refuses its own output, and an
    // out-of-enum value is a ZodError rather than the refusal every other parameter answers.
    const p = permitsFor(z.object({ rank: z.number(), status: z.enum(['open', 'closed']) }));
    const schema = collectionQuerySchema({
      filterable: { ...p.filter('rank', ['equals']), ...p.filter('status', ['equals']) },
    });

    expect(schema.parse({ 'filter[rank]': '5' }).filter).toEqual([{ field: 'rank', operator: 'equals', value: 5 }]);
    expect(() => schema.parse({ 'filter[status]': 'nope' })).toThrow(QueryNotPermitted);
  });

  it('refuses through the schema, so a route cannot read the query past the permit-list', () => {
    // Delete the pipe and `request.query` hands back the raw map - every unlisted field and operator is then permitted.
    expect(() => collectionQuerySchema(PERMITS).parse({ sort: 'secret' })).toThrow(
      /Sorting by "secret" is not supported/,
    );
  });
});

describe('the shorthand key of an in-only name', () => {
  const permitsWithInOnly = {
    filterable: {
      ...permitsFor(z.object({ activities: z.array(z.enum(['beach', 'diving'])) })).filter('activities', ['in']),
    },
  } as const;
  const { properties } = z.toJSONSchema(collectionQuerySchema(permitsWithInOnly), { io: 'input' }) as {
    properties: Record<string, { type?: string; param?: { style?: string; explode?: boolean } }>;
  };
  // Read the parameter the way the file's existing `named(...)` helper does: look it up by name.
  const named = (name: string): (typeof properties)[string] | undefined => properties[name];

  it('declares the shorthand key of an in-only name as a comma list in the document', () => {
    expect(named('filter[activities]')).toMatchObject({ type: 'array', param: { style: 'form', explode: false } });
  });
});

describe('resourceQuerySchema', () => {
  const PERMITS: ResourceQueryPermits = { fields: { links: ['shortUrl'] }, include: ['owner'] };
  const resource = resourceQuerySchema(PERMITS);

  it('declares a parameter per permitted family and none for the collection ones', () => {
    const { properties } = z.toJSONSchema(resourceQuerySchema(PERMITS), { io: 'input' }) as {
      properties: Record<string, unknown>;
    };

    expect(Object.keys(properties).sort()).toEqual(['fields[links]', 'include']);
  });

  it('reads the bracket fieldset and the comma-separated include', () => {
    expect(resource.parse({ 'fields[links]': 'shortUrl', include: 'owner' })).toEqual({
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    });
  });

  it('leaves `include` absent where the parameter was not sent, and empty where it was sent empty', () => {
    expect(resource.parse({}).include).toBeUndefined();
    expect(resource.parse({ include: '' }).include).toEqual([]);
  });

  it('refuses a relationship path outside the permit-list', () => {
    expect(() => resource.parse({ include: 'author' })).toThrow(QueryNotPermitted);
  });

  it('refuses a collection family, which one resource has nowhere to put', () => {
    expect(() => resource.parse({ 'page[limit]': '10' })).toThrow(QueryNotPermitted);
  });
});

describe('the emitted parameters', () => {
  const places = permitsFor(
    z.object({ name: z.string(), openState: z.object({ status: z.enum(['open', 'closed', 'unknown']) }) }),
  );
  const permits = {
    filterable: { ...places.filter('openState.status', ['equals']), ...places.filter('name', ['contains']) },
    sortable: ['name'],
    fields: { places: ['name'] },
    include: ['media'],
  } as const;
  const route = createRoute({
    method: 'get',
    path: '/places',
    request: { query: collectionQuerySchema(permits) },
    responses: { 200: { description: 'ok' } },
  });
  const app = new OpenAPIHono().openapi(route, (c) => c.body(null, 200));
  const parameters = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 't', version: '1' } }).paths?.[
    '/places'
  ]?.get?.parameters as { name: string; style?: string; explode?: boolean; schema?: unknown }[];
  const named = (name: string): (typeof parameters)[number] | undefined =>
    parameters.find((parameter) => parameter.name === name);

  it('publishes the page window as integers within its bounds', () => {
    expect(named('page[limit]')?.schema).toMatchObject({ type: 'integer', minimum: 1, maximum: 100 });
    expect(named('page[offset]')?.schema).toMatchObject({ type: 'integer', minimum: 0 });
  });

  it('publishes sort as a list of tokens', () => {
    expect(named('sort')).toMatchObject({
      style: 'form',
      explode: false,
      schema: { type: 'array', items: { enum: ['name', '-name'] } },
    });
  });

  it('publishes one parameter per equality path, typed by the attribute', () => {
    expect(named('filter[openState.status]')?.schema).toMatchObject({ enum: ['open', 'closed', 'unknown'] });
    expect(named('filter[name]')).toBeUndefined();
  });

  it('publishes the long form with its paths and operators enumerated', () => {
    expect(named('filter')).toMatchObject({ style: 'deepObject' });
    expect(JSON.stringify(named('filter')?.schema)).toContain('"contains"');
  });

  it('publishes each fieldset and include as a list of names', () => {
    expect(named('fields[places]')?.schema).toMatchObject({ type: 'array', items: { enum: ['name'] } });
    expect(named('include')?.schema).toMatchObject({ type: 'array', items: { enum: ['media'] } });
  });
});
