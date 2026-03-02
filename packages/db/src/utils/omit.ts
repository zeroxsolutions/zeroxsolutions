export const defaultSelectOmit = {
  deletedAt: true,
} as const;

export const defaultInsertOmit = {
  id: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;
