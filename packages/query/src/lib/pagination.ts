/** A resolved page window derived from JSON:API `page[offset]` / `page[limit]`. */
export interface Pagination {
  offset: number;
  limit: number;
}

/** Defaults and caps applied when resolving a page window. */
export interface PaginationOptions {
  defaultLimit?: number;
  maxLimit?: number;
}
