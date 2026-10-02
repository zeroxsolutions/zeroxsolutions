import { createDynamicRoute, createStaticRoute } from '../lib/create-route.js';
import { defineSearch } from './define-search.js';
import { day, flag, listOf, numeric, oneOf, paging, record, sortOf, text } from './keys.js';

export type PlaceId = `place_${string}`;
export type PostId = `post_${string}`;
export type CommentId = `comment_${string}`;

const isPlaceId = (value: string): value is PlaceId => /^place_[0-9a-z]+$/.test(value);
const isPostId = (value: string): value is PostId => /^post_[0-9a-z]+$/.test(value);
const isCommentId = (value: string): value is CommentId => /^comment_[0-9a-z]+$/.test(value);

function checked<Id extends string>(isId: (value: string) => value is Id, value: string): Id {
  if (!isId(value)) throw new Error(`${value} is not an id this fixture's routes read`);
  return value;
}

// Each id passes the guard its route reads it with, so no spec casts a string into one.
export const PLACE_ID = checked(isPlaceId, 'place_01k');
export const POST_ID = checked(isPostId, 'post_1');
export const COMMENT_ID = checked(isCommentId, 'comment_1');

/** Travel's back-office places list: text filters, a status, a column sort, a choice of sizes, a sheet. */
export const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 20 }),
    status: oneOf(['draft', 'published', 'archived']),
    region: text({ max: 20 }),
    sort: sortOf(['place', 'region', 'status', 'updated'], { default: '-updated' }),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
    place: record(isPlaceId, { also: ['new'] }),
  },
);

/** Travel's moderation queue: a tab with a default, a facet list, and two record keys for one sheet. */
export const moderation = defineSearch(
  createStaticRoute('/moderation', () => '/moderation'),
  {
    status: oneOf(['open', 'appealed', 'resolved'], { default: 'open' }),
    type: listOf(['post', 'comment']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
    post: record(isPostId),
    comment: record(isCommentId),
  },
);

/** A dynamic route carrying the kinds no travel screen uses yet, with a fixed page size. */
export const trip = defineSearch(
  createDynamicRoute<{ tripId: string }>('/trips/:tripId', ({ tripId }) => `/trips/${tripId}`),
  {
    from: day(),
    open: flag('now'),
    price: numeric({ min: 0, max: 1000, integer: true }),
    sort: sortOf(['name', 'added'], { several: true }),
    q: text({ max: 20, role: 'view' }),
    ...paging({ size: 20 }),
  },
);
