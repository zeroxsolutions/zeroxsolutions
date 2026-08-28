import { z } from 'zod';
import type { ZodType } from 'zod';
import type { CollectionQueryPermits, FilterableField, GuardedCollectionQuery } from '../../index.js';
import { collectionQueryParser } from './query-parser.js';

/** A query string carries text, so every declared parameter is an optional string. */
const param = (description: string): z.ZodOptional<z.ZodString> => z.string().optional().describe(description);

const listing = (names: readonly string[]): string => names.join('`, `');

/**
 * Declares the query parameters a list endpoint accepts, off the same permit-list that guards it - so the document a
 * client reads and the permit-list the server enforces cannot disagree about what is permitted. A family the
 * permit-list omits gets no parameter: an endpoint that permits no sorting does not advertise `sort`.
 *
 * Its input is the wire and its output is the guarded query, because it pipes through `collectionQueryParser(permits)`:
 * a route hands this to `request.query` and reads a typed `GuardedCollectionQuery` back, so there is no second call to
 * remember and no way to read the query while skipping the permit-list.
 *
 * The input side is deliberately a loose map of strings. `renderCollectionQuery` writes the filter family under
 * positional labels (`filter[f0][condition][path]`, `f1`, ...) that no fixed shape can enumerate, and a strict object
 * drops what it does not name - which for `filter` means every row instead of the matching ones.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6, measured 2026-08-28)
 */
export function collectionQuerySchema<FilterItem extends ZodType>(
  permits: CollectionQueryPermits<FilterItem> & { filterItem: FilterItem },
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<ReturnType<FilterItem['parse']>>>>;
export function collectionQuerySchema(
  permits?: CollectionQueryPermits,
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedCollectionQuery<unknown>>>;
export function collectionQuerySchema(
  permits: CollectionQueryPermits = {},
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodOptional<z.ZodString>>, z.core.$loose>,
  z.ZodTransform<GuardedCollectionQuery<unknown>, Record<string, string | undefined>>
> {
  const { defaultLimit = 20, maxLimit = 100 } = permits;
  const shape: Record<string, z.ZodOptional<z.ZodString>> = {
    'page[offset]': param('Zero-based record offset.'),
    'page[limit]': param(`Page size (1-${maxLimit}, default ${defaultLimit}).`),
  };

  const sortable = permits.sortable ?? [];
  if (sortable.length > 0) {
    shape['sort'] = param(
      'Comma-separated sort fields; a leading `-` sorts descending. ' + `Permitted: \`${listing(sortable)}\`.`,
    );
  }

  const filterable = Object.entries(permits.filterable ?? {}).filter(
    (entry): entry is [string, FilterableField] => entry[1] !== undefined,
  );
  if (filterable.length > 0) {
    // One parameter for the whole family: its keys are positional, so the permitted pairs are named in the description.
    shape['filter'] = param(
      'Filter conditions, as `filter[<label>][condition][path|operator|value]`. Permitted: ' +
        filterable.map(([field, { operators }]) => `\`${field}\` (${operators.join(', ')})`).join(', ') +
        '.',
    );
  }

  for (const [type, names] of Object.entries(permits.fields ?? {})) {
    shape[`fields[${type}]`] = param(
      `Comma-separated attributes of \`${type}\` to return. Permitted: \`${listing(names)}\`.`,
    );
  }

  const include = permits.include ?? [];
  if (include.length > 0) {
    shape['include'] = param(
      `Comma-separated relationship paths to compound into \`included\`. Permitted: \`${listing(include)}\`.`,
    );
  }

  return z.looseObject(shape).transform((raw) => collectionQueryParser(permits).parse(raw));
}
