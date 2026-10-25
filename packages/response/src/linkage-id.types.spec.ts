import { z, type input, type output } from 'zod';
import { toMany, toOne } from './relationship.js';
import { readRequestDocument, requestDocumentSchema } from './request-document.js';
import { jsonApiResource } from './resource.js';

/**
 * A resource that declares its id types it wherever another resource names it: a linkage in a document's
 * `relationships`, and a request document's `data.id` and linkage. An object of it in `included` is parsed against it
 * and not typed by it. A regression turns a `@ts-expect-error` below into an unused directive, so this file only counts
 * where `typecheck` covers spec files.
 */

const placeId = z.templateLiteral(['place_', z.string()]);
const tagId = z.templateLiteral(['tag_', z.string()]);
const postId = z.templateLiteral(['post_', z.string()]);

const places = jsonApiResource('places', z.object({ name: z.string() }), { id: placeId });
const tags = jsonApiResource('tags', z.object({ label: z.string() }), { id: tagId });
const notes = jsonApiResource('notes', z.object({ body: z.string() }));
const posts = jsonApiResource('posts', z.object({ title: z.string() }), {
  id: postId,
  relationships: {
    place: toOne(
      () => places,
      (row) => row['place'],
    ),
    tags: toMany(
      () => tags,
      (row) => row['tags'],
    ),
    note: toOne(
      () => notes,
      (row) => row['note'],
    ),
  },
});

type IsExact<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Post = output<typeof posts.document>['data'];
type Relationships = NonNullable<Post['relationships']>;

const toOneId: IsExact<NonNullable<NonNullable<Relationships['place']>['data']>['id'], `place_${string}`> = true;
const toManyId: IsExact<
  NonNullable<Relationships['tags']>['data'],
  { type: 'tags'; id: `tag_${string}` }[] | undefined
> = true;
const undeclaredId: IsExact<NonNullable<NonNullable<Relationships['note']>['data']>['id'], string> = true;
const collectionLinkage: IsExact<
  NonNullable<
    NonNullable<NonNullable<output<typeof posts.collectionDocument>['data'][number]['relationships']>['place']>['data']
  >['id'],
  `place_${string}`
> = true;

const update = requestDocumentSchema(posts, 'update', { attributes: ['title'], relationships: ['place', 'tags'] });
type UpdateIn = input<typeof update>;
type UpdateOut = output<typeof update>;
const updateId: IsExact<UpdateIn['data']['id'], `post_${string}`> = true;
const requestToOne: IsExact<
  NonNullable<NonNullable<NonNullable<UpdateIn['data']['relationships']>['place']>['data']>['id'],
  `place_${string}`
> = true;
const read = (document: UpdateOut): void => {
  const { relationships } = readRequestDocument(document, { id: 'post_1' });
  // An update may leave a relationship out, which keeps its current value.
  const one: IsExact<typeof relationships.place, `place_${string}` | null | undefined> = true;
  const many: IsExact<typeof relationships.tags, `tag_${string}`[] | undefined> = true;
  void [one, many];
};

// Never called: these cases are for the type check alone.
const refused = (relationships: Relationships): void => {
  // @ts-expect-error - a relationship the resource does not declare is no member of its document
  void relationships.author;
  const sent: UpdateIn = {
    // @ts-expect-error - an update names its own resource's id, never another type's
    data: { type: 'posts', id: 'place_1', relationships: { place: { data: { type: 'places', id: 'place_1' } } } },
  };
  const linked: UpdateIn = {
    // @ts-expect-error - a linkage names the id of the type it points at
    data: { type: 'posts', id: 'post_1', relationships: { place: { data: { type: 'places', id: 'post_1' } } } },
  };
  void [sent, linked];
};

describe('a linkage to a resource that declares its id', () => {
  it('holds the linkage, the included object and the request to that id at runtime', () => {
    void [toOneId, toManyId, undeclaredId, collectionLinkage, updateId, requestToOne];
    void [read, refused];
    const linked = (id: string): unknown => ({
      data: {
        type: 'posts',
        id: 'post_1',
        attributes: { title: 't' },
        relationships: { place: { data: { type: 'places', id } } },
      },
    });
    expect(posts.document.safeParse(linked('place_1')).success).toBe(true);
    expect(posts.document.safeParse(linked('post_1')).success).toBe(false);

    const including = (id: string): unknown => ({
      data: { type: 'posts', id: 'post_1', attributes: { title: 't' } },
      included: [{ type: 'places', id, attributes: { name: 'n' } }],
    });
    expect(posts.document.safeParse(including('place_1')).success).toBe(true);
    expect(posts.document.safeParse(including('tag_1')).success).toBe(false);

    const sending = (id: string, place: string): unknown => ({
      data: { type: 'posts', id, relationships: { place: { data: { type: 'places', id: place } } } },
    });
    expect(update.safeParse(sending('post_1', 'place_1')).success).toBe(true);
    expect(update.safeParse(sending('place_1', 'place_1')).success).toBe(false);
    expect(update.safeParse(sending('post_1', 'post_1')).success).toBe(false);
  });
});
