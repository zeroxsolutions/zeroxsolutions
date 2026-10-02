import type { SearchCodec, Values } from './codec.js';

/** The last page `total` rows fill at the state's size, and never less than 1. */
export function lastPage(codec: SearchCodec, state: Values, total: number): number {
  const page = codec.pageName === undefined ? undefined : codec.keyOf(codec.pageName).paging;
  const fixed = page?.part === 'page' ? page.fixedSize : null;
  const size = codec.sizeName === undefined ? (fixed ?? 1) : (state[codec.sizeName] as number);
  return Math.max(1, Math.ceil(total / size));
}
