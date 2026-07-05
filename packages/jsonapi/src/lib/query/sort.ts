/** A single sort instruction — structurally the house `OrderByValue`. */
export interface SortField {
  field: string;
  direction: 'asc' | 'desc';
}

/** Parses a JSON:API `sort` param (`"-createdAt,name"`; leading `-` = descending) into ordered entries. */
export function parseSort(sort: string | undefined): SortField[] {
  if (!sort) return [];
  return sort
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) =>
      token.startsWith('-')
        ? { field: token.slice(1), direction: 'desc' as const }
        : { field: token, direction: 'asc' as const },
    );
}
