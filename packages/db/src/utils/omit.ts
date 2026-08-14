/** Columns dropped from a select DTO by default - hides the soft-delete marker. */
export const defaultSelectOmit = {
  deletedAt: true,
} as const;

/** Columns dropped from a response DTO by default - an audit trail is persistence, not wire data. */
export const defaultResponseOmit = {
  ...defaultSelectOmit,
  createdAt: true,
  updatedAt: true,
} as const;

/** Columns dropped from an insert DTO by default - the DB owns id and the audit timestamps. */
export const defaultInsertOmit = {
  ...defaultResponseOmit,
  id: true,
} as const;
