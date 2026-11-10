import { Hono } from 'hono';
import { hc } from 'hono/client';
import { validator } from 'hono/validator';
import { pathOf } from './path-of.js';

const app = new Hono()
  .get('/api/v1/posts/:postId/photos/:photoId', (c) => c.body(null))
  .get(
    '/api/v1/banners/:bannerId/image',
    validator('query', (query) => query as { imageId: string }),
    (c) => c.body(null),
  );
const paths = hc<typeof app>('http://gateway.invalid');

describe('pathOf', () => {
  it('answers the path an endpoint is at, relative, so a browser resolves it against its own origin', () => {
    expect(
      pathOf(paths.api.v1.posts[':postId'].photos[':photoId'], { param: { postId: 'post_1', photoId: 'photo_2' } }),
    ).toBe('/api/v1/posts/post_1/photos/photo_2');
  });

  it('escapes each param as one segment, so one naming a path of its own cannot climb out of the route', () => {
    expect(
      pathOf(paths.api.v1.posts[':postId'].photos[':photoId'], {
        param: { postId: 'post_../x', photoId: 'photo_a?b' },
      }),
    ).toBe('/api/v1/posts/post_..%2Fx/photos/photo_a%3Fb');
  });

  it('carries the query after the path', () => {
    expect(
      pathOf(paths.api.v1.banners[':bannerId'].image, {
        param: { bannerId: 'banner_1' },
        query: { imageId: 'image_2' },
      }),
    ).toBe('/api/v1/banners/banner_1/image?imageId=image_2');
  });

  it('takes every param the route declares', () => {
    const photo = paths.api.v1.posts[':postId'].photos[':photoId'];
    // @ts-expect-error - the photo route declares `photoId` as well, so a path without it does not compile
    assertType<() => string>(() => pathOf(photo, { param: { postId: 'post_1' } }));
  });
});
