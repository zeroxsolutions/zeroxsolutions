import { z } from 'zod';
import type { FilterTree, RawFilterCondition } from '../filter.js';
import { guardCollectionQuery, type ParsedCollectionQuery } from '../guard-query.js';
import { MalformedQueryParam } from '../query-error.js';
import type { CollectionQuerySpec, GuardedCollectionQuery } from '../query-spec.js';

/**
 * A query string carries text, so a family whose value is structured crosses JSON-encoded.
 *
 * That is the whole reason this spelling needs no parser of its own: the structure arrives as JSON,
 * which zod reads directly, so what would be a bracket tokenizer elsewhere is one `JSON.parse` and a
 * schema. A caller reading this file should find no hand-written grammar, and if one appears, the
 * family carrying it has stopped being JSON.
 */
const jsonParam = <T extends z.ZodType>(item: T, parameter: string) =>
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

const describe = (text: string) => text;

/**
 * Declares the query parameters a collection endpoint accepts in the **JSON spelling**, off the same
 * spec that guards it - so the document a client reads and the permit-list the server enforces cannot
 * disagree about what is permitted.
 *
 * **Its input is the wire and its output is the guarded query**, because it pipes through
 * `guardCollectionQuery`. A route hands this to `request.query` and reads a typed
 * `GuardedCollectionQuery` back, so there is no second call to remember and therefore no way to read
 * the query while skipping the permit-list.
 *
 * A family the spec omits gets no parameter at all: an endpoint that permits no sorting does not
 * advertise `sort`, and a client that sends it is refused rather than quietly ignored.
 *
 * @param spec - what this endpoint permits; an omitted permit-list permits nothing
 */
export function collectionQuerySchema<FilterItem extends z.ZodType>(
  spec: CollectionQuerySpec<FilterItem> & { filterItem: FilterItem },
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<ReturnType<FilterItem['parse']>>>>;
export function collectionQuerySchema(
  spec?: CollectionQuerySpec,
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<unknown>>>;
export function collectionQuerySchema(spec: CollectionQuerySpec = {}) {
  const { defaultLimit = 20, maxLimit = 100 } = spec;

  // Refused rather than clamped, so `limit=100000` cannot pass for a request the server honored: every
  // other family here refuses what it was not given, and a page window silently rewritten is the one
  // place a caller would never learn the answer was not the one they asked for.
  const shape: Record<string, z.ZodType> = {
    offset: z.coerce.number().int().nonnegative().default(0).describe(describe('Zero-based record offset.')),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(maxLimit)
      .default(defaultLimit)
      .describe(describe(`Page size (1-${maxLimit}, default ${defaultLimit}).`)),
  };

  const sortable = spec.sortable ?? [];
  if (sortable.length > 0) {
    shape['sort'] = jsonParam(z.array(sortFieldSchema), 'sort')
      .optional()
      .describe(describe(`JSON array of \`{ field, direction }\`. Permitted fields: \`${sortable.join('`, `')}\`.`));
  }

  const filterable = Object.keys(spec.filterable ?? {});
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

  const fields = spec.fields ?? {};
  if (Object.keys(fields).length > 0) {
    shape['fields'] = jsonParam(z.record(z.string(), z.array(z.string())), 'fields')
      .optional()
      .describe(describe('JSON object of `{ [type]: attributeNames }` to return.'));
  }

  const include = spec.include ?? [];
  if (include.length > 0) {
    shape['include'] = jsonParam(z.array(z.string()), 'include')
      .optional()
      .describe(describe(`JSON array of relationship paths. Permitted: \`${include.join('`, `')}\`.`));
  }

  // Strict: a parameter the spec never declared is refused, not dropped. A typo in `filter` that read
  // as "no filter" would answer with every row rather than none.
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
    return guardCollectionQuery(parsed, spec);
  });
}
