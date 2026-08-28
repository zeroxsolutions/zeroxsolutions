import { z } from 'zod';
import type { GuardedCollectionQuery } from '../collection-query.js';
import type { FilterTree, RawFilterCondition } from '../filter.js';
import { guardCollectionQuery, type ParsedCollectionQuery } from '../guard-query.js';
import { MalformedQueryParam } from '../query-error.js';
import type { CollectionQueryPermits } from '../query-permits.js';

/** Reads a family off its JSON text - a family that stops being JSON is what would force a grammar into this file. */
const jsonParam = <T extends z.ZodType>(
  item: T,
  parameter: string,
): z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<unknown, string>>, T> =>
  z
    .string()
    .transform((raw, ctx): unknown => {
      try {
        return JSON.parse(raw);
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: new MalformedQueryParam(parameter, 'it is not valid JSON').message,
        });
        return z.NEVER;
      }
    })
    .pipe(item);

const sortFieldSchema = z.object({
  field: z.string().min(1),
  direction: z.enum(['asc', 'desc']),
});

const conditionSchema = z.object({
  field: z.string().min(1),
  operator: z.string().min(1),
  value: z.unknown().optional(),
});

/** A condition, or a group joining child nodes by one conjunction - the same tree both spellings produce. */
const filterNodeSchema: z.ZodType<FilterTree<RawFilterCondition>> = z.lazy(() =>
  z.union([z.object({ conjunction: z.enum(['and', 'or']), children: z.array(filterNodeSchema) }), conditionSchema]),
) as z.ZodType<FilterTree<RawFilterCondition>>;

const describe = (text: string): string => text;

/**
 * Declares the query parameters a collection endpoint accepts in the JSON spelling, off the same permit-list that
 * guards it - so the document a client reads and the permit-list the server enforces cannot disagree about what is
 * permitted.
 *
 * Its input is the wire and its output is the guarded query, because it pipes through `guardCollectionQuery`: a route
 * hands this to `request.query` and reads a typed `GuardedCollectionQuery` back, so there is no second call to remember
 * and no way to read the query while skipping the permit-list.
 *
 * A family the permit-list omits gets no parameter at all - an endpoint that permits no sorting does not advertise
 * `sort`, and a client that sends it is refused rather than quietly ignored.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6, measured 2026-08-28)
 */
export function collectionQuerySchema<FilterItem extends z.ZodType>(
  permits: CollectionQueryPermits<FilterItem> & { filterItem: FilterItem },
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<ReturnType<FilterItem['parse']>>>>;
export function collectionQuerySchema(
  permits?: CollectionQueryPermits,
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<unknown>>>;
export function collectionQuerySchema(
  permits: CollectionQueryPermits = {},
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodType>, z.core.$strict>,
  z.ZodTransform<GuardedCollectionQuery<unknown>, Record<string, unknown>>
> {
  const { defaultLimit = 20, maxLimit = 100 } = permits;

  const shape: Record<string, z.ZodType> = {
    offset: z.coerce.number().int().nonnegative().default(0).describe(describe('Zero-based record offset.')),
    // Refused rather than clamped: every other family here refuses what it was not given, and a page window silently
    // rewritten is the one place a caller would never learn the answer was not the one they asked for.
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(maxLimit)
      .default(defaultLimit)
      .describe(describe(`Page size (1-${maxLimit}, default ${defaultLimit}).`)),
  };

  const sortable = permits.sortable ?? [];
  if (sortable.length > 0) {
    shape['sort'] = jsonParam(z.array(sortFieldSchema), 'sort')
      .optional()
      .describe(describe(`JSON array of \`{ field, direction }\`. Permitted fields: \`${sortable.join('`, `')}\`.`));
  }

  const filterable = Object.keys(permits.filterable ?? {});
  if (filterable.length > 0) {
    shape['filter'] = jsonParam(z.array(filterNodeSchema), 'filter')
      .optional()
      .describe(
        describe(
          'JSON array of `{ field, operator, value }`, or `{ conjunction, children }` groups. ' +
            `Permitted fields: \`${filterable.join('`, `')}\`.`,
        ),
      );
  }

  const fields = permits.fields ?? {};
  if (Object.keys(fields).length > 0) {
    shape['fields'] = jsonParam(z.record(z.string(), z.array(z.string())), 'fields')
      .optional()
      .describe(describe('JSON object of `{ [type]: attributeNames }` to return.'));
  }

  const include = permits.include ?? [];
  if (include.length > 0) {
    shape['include'] = jsonParam(z.array(z.string()), 'include')
      .optional()
      .describe(describe(`JSON array of relationship paths. Permitted: \`${include.join('`, `')}\`.`));
  }

  // Strict: an undeclared parameter is refused, not dropped - a typo in `filter` would answer with every row, not none.
  return z.strictObject(shape).transform((raw): GuardedCollectionQuery<unknown> => {
    const filter = (raw['filter'] ?? []) as FilterTree<RawFilterCondition>[];
    const parsed: ParsedCollectionQuery = {
      offset: raw['offset'] as number,
      limit: raw['limit'] as number,
      sort: (raw['sort'] ?? []) as ParsedCollectionQuery['sort'],
      filter,
      fields: (raw['fields'] ?? {}) as Record<string, string[]>,
      include: (raw['include'] ?? []) as string[],
    };
    return guardCollectionQuery(parsed, permits);
  });
}
