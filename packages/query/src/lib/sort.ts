/** A single sort instruction. */
export interface SortField {
  field: string;
  direction: 'asc' | 'desc';
}
