import { z } from 'zod';
import type { GuardedCollectionQuery } from '../lib/collection-query.js';
import type { FilterTree, RawFilterCondition } from '../lib/filter.js';
import { guardCollectionQuery, guardResourceQuery, type ParsedCollectionQuery } from '../lib/guard-query.js';
import { MalformedQueryParam } from '../lib/query-error.js';
import type { CollectionQueryPermits, ResourceQueryPermits } from '../lib/query-permits.js';
import type { ResourceQuery } from '../lib/resource-query.js';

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

/** The two document-shaping families, declared once so a collection and a read-one advertise the same parameter. */
function documentShapeParams(permits: ResourceQueryPermits): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};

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

  return shape;
}

/**
 * Reads the two document-shaping families out of a validated map - an absent `include` stays absent, which the
 * standard reads as a different request from an empty one.
 */
const readDocumentShape = (raw: Record<string, unknown>): ResourceQuery => ({
  fields: (raw['fields'] ?? {}) as Record<string, string[]>,
  include: raw['include'] as string[] | undefined,
});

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
 *   transform escapes it, against what zod documents (zod@4.3.6)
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

  Object.assign(shape, documentShapeParams(permits));

  // Strict: an undeclared parameter is refused, not dropped - a typo in `filter` would answer with every row, not none.
  return z.strictObject(shape).transform((raw): GuardedCollectionQuery<unknown> => {
    const filter = (raw['filter'] ?? []) as FilterTree<RawFilterCondition>[];
    const parsed: ParsedCollectionQuery = {
      offset: raw['offset'] as number,
      limit: raw['limit'] as number,
      sort: (raw['sort'] ?? []) as ParsedCollectionQuery['sort'],
      filter,
      ...readDocumentShape(raw),
    };
    return guardCollectionQuery(parsed, permits);
  });
}

/**
 * Declares the query parameters a read-one endpoint accepts in the JSON spelling, off the same permit-list that guards
 * it. A single resource has no page to walk and no ordering over one row, so what is left is the two families that
 * shape the DOCUMENT - and they are the same two a collection permits, spelled the same way.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing, so the route accepts no
 *   parameter at all
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6)
 */
export function resourceQuerySchema(
  permits: ResourceQueryPermits = {},
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodType>, z.core.$strict>,
  z.ZodTransform<ResourceQuery, Record<string, unknown>>
> {
  // Strict, like the collection above: an undeclared parameter is refused rather than dropped.
  return z
    .strictObject(documentShapeParams(permits))
    .transform((raw): ResourceQuery => guardResourceQuery(readDocumentShape(raw), permits));
}
