import { z } from 'zod';
import type { ZodType } from 'zod';
import {
  type GuardedCollectionQuery,
  type PermittedCollectionQuery,
  type PermittedResourceQuery,
} from './collection-query.js';
import { QueryNotPermitted } from './query-error.js';
import { type CollectionQueryPermits, type FilterableField, type ResourceQueryPermits } from './query-permits.js';
import { parseCollectionQuery, parseResourceQuery } from './query-parser.js';

/** A query string carries text, so every declared parameter is an optional string. */
const param = (description: string): z.ZodOptional<z.ZodString> => z.string().optional().describe(description);

const listing = (names: readonly string[]): string => names.join('`, `');

/** The two document-shaping families, declared once so a collection and a read-one advertise the same parameter. */
function documentShapeParams(permits: ResourceQueryPermits): Record<string, z.ZodOptional<z.ZodString>> {
  const shape: Record<string, z.ZodOptional<z.ZodString>> = {};

  const computed = permits.computed ?? {};
  for (const type of new Set([...Object.keys(permits.fields ?? {}), ...Object.keys(computed)])) {
    const names = [...(permits.fields?.[type] ?? []), ...(computed[type] ?? [])];
    shape[`fields[${type}]`] = param(
      `Comma-separated fields of \`${type}\` to return; every permitted one where this is omitted. Permitted: \`${listing(names)}\`.`,
    );
  }

  const include = permits.include ?? [];
  if (include.length > 0) {
    shape['include'] = param(
      `Comma-separated relationship paths to compound into \`included\`. Permitted: \`${listing(include)}\`.`,
    );
  }

  return shape;
}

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
 *   transform escapes it, against what zod documents (zod@4.3.6)
 */
export function collectionQuerySchema<const P extends CollectionQueryPermits & { filterItem: ZodType }>(
  permits: P,
): z.ZodPipe<z.ZodObject, z.ZodTransform<PermittedCollectionQuery<ReturnType<P['filterItem']['parse']>, P>>>;
export function collectionQuerySchema<const P extends CollectionQueryPermits = CollectionQueryPermits>(
  permits?: P,
): z.ZodPipe<z.ZodObject, z.ZodTransform<PermittedCollectionQuery<unknown, P>>>;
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

  Object.assign(shape, documentShapeParams(permits));

  return z.looseObject(shape).transform((raw) => parseCollectionQuery(raw, permits));
}

/**
 * Declares the query parameters a read-one endpoint accepts, off the same permit-list that guards it. A single
 * resource has no page to walk and no ordering over one row, so what is left is the two families that shape the
 * DOCUMENT - and they are the same two a collection permits, spelled the same way.
 *
 * Every other parameter is refused BY NAME rather than by a strict object, so an endpoint answers one refusal type: a
 * strict breach is a `ZodError` a client reads as a shape complaint, where this carries the parameter and a code.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing, so the route accepts no
 *   parameter at all
 * @throws QueryNotPermitted on a value outside the permit-list - out of `safeParse` as well, because a throwing
 *   transform escapes it, against what zod documents (zod@4.3.6)
 */
export function resourceQuerySchema<const P extends ResourceQueryPermits = ResourceQueryPermits>(
  permits?: P,
): z.ZodPipe<
  z.ZodObject<Record<string, z.ZodOptional<z.ZodString>>, z.core.$loose>,
  z.ZodTransform<PermittedResourceQuery<P>, Record<string, string | undefined>>
> {
  const shape = documentShapeParams(permits ?? {});

  return z.looseObject(shape).transform((raw): PermittedResourceQuery<P> => {
    const undeclared = Object.keys(raw).find((name) => shape[name] === undefined);
    if (undeclared !== undefined) {
      throw new QueryNotPermitted(undeclared, `The query parameter "${undeclared}" cannot be processed.`);
    }
    return parseResourceQuery(raw as Record<string, string | undefined>, permits);
  });
}
