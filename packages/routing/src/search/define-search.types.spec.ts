import { createStaticRoute } from '../lib/create-route.js';
import { defineSearch, type SearchKey, type SearchState } from './index.js';
import { text } from './index.js';
import { COMMENT_ID, moderation, PLACE_ID, places, POST_ID } from './define-search.testing.js';

type Places = SearchState<typeof places>;
type Moderation = SearchState<typeof moderation>;

const listed: Places = {
  q: '',
  status: 'draft',
  region: '',
  sort: '-place',
  page: 1,
  size: 20,
  place: PLACE_ID,
};
const created: Places = { ...listed, place: 'new' };
const post: Moderation = { status: 'open', type: [], page: 1, size: 10, post: POST_ID, comment: null };
const comment: Moderation = { ...post, post: null, comment: COMMENT_ID };

// @ts-expect-error - a value the route does not offer
places.build(listed, { status: 'publishd' });
// @ts-expect-error - a key the route does not declare
places.build(listed, { stauts: 'draft' });
// @ts-expect-error - a size the route does not offer
places.build(listed, { size: 25 });
// @ts-expect-error - two records open at once
const both: Moderation = { ...post, comment: COMMENT_ID };
// @ts-expect-error - a bare string where the place id or a declared word is due
const bare: Places = { ...listed, place: 'somewhere' };
// @ts-expect-error - a text key without its maximum
text({});
const checked: SearchKey<string, 'filter'> = text({ max: 2, is: (value) => value.length === 2 });
const checkedView: SearchKey<string, 'view'> = text({ max: 2, role: 'view', is: (value) => value.length === 2 });
// @ts-expect-error - a check answers whether the value has its shape, and nothing else
text({ max: 2, is: (value: string) => value.length });
const unpaged = defineSearch(
  createStaticRoute('/notes', () => '/notes'),
  { q: text({ max: 20 }) },
);
const lastPageOfUnpaged = (): number =>
  // @ts-expect-error - a route that declares no paging has no last page
  unpaged.lastPage(unpaged.read('').state, 1);

describe('the search types', () => {
  it('cost nothing at runtime', () => {
    void [listed, created, post, comment, both, bare, lastPageOfUnpaged, checked, checkedView];
    expect(true).toBe(true);
  });
});
