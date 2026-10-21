import { z, type output } from 'zod';
import { listResponse, okResponse } from './api-response.js';
import { jsonApiResource } from './resource.js';

/**
 * A resource that declares its id types `data.id` in every document it answers, and the row it serializes. A
 * regression turns a `@ts-expect-error` below into an unused directive, so this file only counts where `typecheck`
 * covers spec files.
 */

const postId = z.templateLiteral(['post_', z.string()]);
const posts = jsonApiResource('posts', z.object({ title: z.string() }), { id: postId });
const notes = jsonApiResource('notes', z.object({ body: z.string() }));

type IsExact<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const oneId: IsExact<output<typeof posts.document>['data']['id'], `post_${string}`> = true;
const manyId: IsExact<output<typeof posts.collectionDocument>['data'][number]['id'], `post_${string}`> = true;
const undeclared: IsExact<output<typeof notes.document>['data']['id'], string> = true;

const okRoute = okResponse('A post.', posts);
const listRoute = listResponse('The posts.', posts);
const routeOneId: IsExact<
  output<(typeof okRoute.content)['application/vnd.api+json']['schema']>['data']['id'],
  `post_${string}`
> = true;
const routeManyId: IsExact<
  output<(typeof listRoute.content)['application/vnd.api+json']['schema']>['data'][number]['id'],
  `post_${string}`
> = true;

// Never called: these cases are for the type check alone.
const refusedRows = async (): Promise<void> => {
  // @ts-expect-error - a row still holding its uuid was never encoded for the wire
  await posts.serialize({ id: '0189a1f4-4000-7000-8000-000000000001', title: 't' });
  const foreign = { id: 'note_1', title: 'u' } as const;
  // @ts-expect-error - every row of a collection is held to the same id
  await posts.serializeMany([{ id: 'post_1', title: 't' }, foreign]);
};

describe('a resource that declares its id', () => {
  it('reads a document whose id the declared schema accepts, and refuses one it does not', () => {
    void [oneId, manyId, undeclared, routeOneId, routeManyId, refusedRows];
    expect(
      posts.document.safeParse({ data: { type: 'posts', id: 'post_1', attributes: { title: 't' } } }).success,
    ).toBe(true);
    expect(
      posts.document.safeParse({ data: { type: 'posts', id: 'note_1', attributes: { title: 't' } } }).success,
    ).toBe(false);
  });

  it('serializes a row under the id it carries', async () => {
    const document = await posts.serialize({ id: 'post_1', title: 't' });
    expect(document.data.id).toBe('post_1');
  });
});
