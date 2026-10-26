# @zeroxsolutions/routing

Tiny route helpers for the ZeroX stack (on `path-to-regexp`): build typed static and dynamic route
descriptors and match a path against them. Isomorphic — runs anywhere JS runs.

## Install

```sh
pnpm add @zeroxsolutions/routing
```

## Quickstart

A route pairs its pattern with the builder that produces a concrete URL, so one declaration serves
both directions — building a link and matching an incoming path:

```ts
import { createStaticRoute, createDynamicRoute } from '@zeroxsolutions/routing';

const home = createStaticRoute('/home', () => '/home');
home.build(); // '/home'
home.matcher('/home'); // truthy
home.matcher('/elsewhere'); // false

const student = createDynamicRoute<{ id: string }>('/students/:id', ({ id }) => `/students/${id}`);
student.build({ id: 'abc' }); // '/students/abc'
student.matcher('/students/abc'); // { path, params: { id: 'abc' }, ... }
student.matcher('/teachers/abc'); // false
```

The builder is passed in rather than derived from the pattern: interpolating the params back into the
pattern is not always the URL you want (a trailing slash, a query string, an absolute origin), and a
function says exactly which one it is.

For a one-off test with no route object, `isMatch` takes the pattern directly:

```ts
import { isMatch } from '@zeroxsolutions/routing';

isMatch('/students/:id', '/students/abc'); // true
isMatch('/students/:id', '/teachers/abc'); // false
```

A builder escapes each param it puts into the path with `pathSegment`, and so does a call that hands a
path param to a client which puts params into its URL as given, as hono's `hc` does. A param holding `/`
or `..` otherwise names another route, and an id's template type, such as `` `trip_${string}` ``, accepts
`trip_../x` all the same. The segment keeps its type:

```ts
import { createDynamicRoute, pathSegment } from '@zeroxsolutions/routing';

const trip = createDynamicRoute<{ tripId: TripId }>('/trips/:tripId', ({ tripId }) => `/trips/${pathSegment(tripId)}`);
pathSegment('trip_../x'); // 'trip_..%2Fx'
await gateway.trips[':tripId'].$get({ param: { tripId: pathSegment(tripId) } });
```

## Paths off hono's typed client

`@zeroxsolutions/routing/hono` answers the path an endpoint of hono's typed client is at, for an
`<img src>` or a link the browser resolves against the app's own origin. `pathOf` escapes each path
param with `pathSegment` before it builds the URL, so a param naming a path of its own stays one
segment, and the route and its params are checked against the client's type rather than spelled by
hand:

```ts
import { hc } from 'hono/client';
import { pathOf } from '@zeroxsolutions/routing/hono';

// `$url` builds an absolute URL, so the client takes any absolute base; only the path and query are answered.
const paths = hc<GatewayApp>('http://gateway.invalid');

pathOf(paths.api.v1.posts[':postId'].photos[':photoId'], { param: { postId, photoId } });
// '/api/v1/posts/post_01.../photos/photo_01...'
pathOf(paths.api.v1.banners[':bannerId'].image, { param: { bannerId }, query: { imageId } });
// '/api/v1/banners/banner_01.../image?imageId=image_01...'
```

The subpath imports nothing from hono at runtime: it calls the endpoint's own `$url`.

## Search params

`@zeroxsolutions/routing/search` declares a route's search params beside its path. `read` turns a URL
into a typed state, and `build` turns a state back into the one href it names:

```ts
import { createStaticRoute } from '@zeroxsolutions/routing';
import { defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 200 }),
    status: oneOf(['draft', 'published']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
  },
);

const { state } = places.read('?q=hoi&page=3');
places.build(state, { status: 'draft' }); // '/places?q=hoi&status=draft'
places.reset(state); // '/places'
```

A text key that holds a value of one shape, such as a filter on one account's id, checks it with `is`.
A value the check refuses reads as absent, so a link with a mistyped id opens the unfiltered list:

```ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const history = defineSearch(
  createStaticRoute('/history', () => '/history'),
  { staff: text({ max: 36, is: (value) => UUID.test(value) }) },
);

history.read('?staff=staff-1').state.staff; // ''
```

The subpath builds on nuqs, which imports React. The root entry imports neither.

### Binding a route to its read

`bindQuery` maps a route's state onto the collection read a gateway permits. Each field, operator, value
and sort column is checked against the permit list, imported as a type, and `toQuery` answers what
`collectionQuery` from `@zeroxsolutions/query` takes:

```ts
import { collectionQuery } from '@zeroxsolutions/query';
import { createStaticRoute } from '@zeroxsolutions/routing';
import { bindQuery, defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

// In an app: import type { placeQueryPermits } from '<the gateway>/schema';
const permits = {
  maxLimit: 50,
  filterable: { name: { operators: ['contains'] }, status: { operators: ['equals'] } },
} as const;

const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 200 }),
    status: oneOf(['draft', 'published']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
  },
);
const placeQuery = bindQuery<typeof permits>()(places, {
  filter: { q: ['name', 'contains'], status: ['status', 'equals'] },
});

collectionQuery<typeof permits>(placeQuery.toQuery(places.read('?status=draft&page=2').state));
// { 'page[offset]': '10', 'page[limit]': '10', 'filter[status]': 'draft' }
```

`@zeroxsolutions/query` is an optional peer: only a screen that calls `bindQuery` installs it. Without the package installed the map compiles
unchecked, so a screen that binds installs it.

## API reference

The version-accurate API **is the shipped types** — every export (`createStaticRoute`,
`createDynamicRoute`, `isMatch`, `pathSegment`, `pathOf` from `./hono`, and the `StaticRoute` / `DynamicRoute` types) carries TSDoc compiled
into `dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/routing/dist/`. This
README does not restate the API — the types are the source of truth and never drift from the version.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/routing
pnpm nx test @zeroxsolutions/routing
```
