import { z } from 'zod';

/**
 * Permit lists for the routes `define-search.testing.ts` declares, shaped like the ones travel's gateways publish:
 * declared `as const`, each filterable field with its operators and, where it holds a set or a number, its type.
 */
export const placeQueryPermits = {
  maxLimit: 50,
  sortable: ['name', 'province', 'status', 'updatedAt'],
  filterable: {
    name: { operators: ['contains', 'equals'] },
    province: { operators: ['contains'] },
    status: { operators: ['equals', 'in'], type: z.enum(['draft', 'published', 'archived']) },
    publishedOn: { operators: ['equals'], type: z.date() },
  },
  fields: { places: ['name', 'province', 'status', 'updatedAt'] },
  include: ['region'],
} as const;

export const moderationQueryPermits = {
  maxLimit: 50,
  filterable: {
    status: { operators: ['equals'], type: z.enum(['open', 'appealed', 'resolved']) },
    kind: { operators: ['equals', 'in'], type: z.enum(['post', 'comment', 'appeal']) },
  },
} as const;

export const tripStopQueryPermits = {
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['contains'] },
    visitDate: { operators: ['equals'], type: z.iso.date() },
    entryCost: { operators: ['lte'], type: z.number() },
    openNow: { operators: ['equals'], type: z.boolean() },
  },
} as const;
