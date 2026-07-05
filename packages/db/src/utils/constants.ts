/** Hard cap on a page's row count — a client-requested `limit` is clamped to this. */
export const MAX_PAGE_SIZE = 100;

/** The offset applied when a query omits `offset` — starts at the first row. */
export const DEFAULT_OFFSET = 0;

/** The page size applied when a query omits `limit`. */
export const DEFAULT_PAGE_SIZE = 20;
