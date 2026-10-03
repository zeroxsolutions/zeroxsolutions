import type { SearchCodec, Values } from './codec.js';
import { MAX_PAGE } from './keys.js';

/**
 * The last page `total` rows fill at the state's size: 1 for a total that is not a finite number, and never past
 * `MAX_PAGE`, since a link to a page past it reads back as page 1.
 */
export function lastPage(codec: SearchCodec, state: Values, total: number): number {
  if (!Number.isFinite(total)) return 1;
  const page = codec.pageName === undefined ? undefined : codec.keyOf(codec.pageName).paging;
  const fixed = page?.part === 'page' ? page.fixedSize : null;
  const size = codec.sizeName === undefined ? (fixed ?? 1) : (state[codec.sizeName] as number);
  return Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / size)));
}
