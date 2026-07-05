/** Columns dropped from a select DTO by default — hides the soft-delete marker. */
export const defaultSelectOmit = {
  deletedAt: true,
} as const;

/** Columns dropped from an insert DTO by default — the DB owns id and the audit timestamps. */
export const defaultInsertOmit = {
  id: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;
