import { z } from 'zod';
import type { ZodType } from 'zod';
import {
  defineJsonApiQuery,
  type FilterableField,
  type GuardedJsonApiQuery,
  type JsonApiQuerySpec,
} from './define-query.js';

/** A query string carries text, so every declared parameter is an optional string. */
const param = (description: string) => z.string().optional().describe(description);

const listing = (names: readonly string[]) => names.join('`, `');

/**
 * Declares the query parameters a list endpoint accepts, off the same spec that guards it - so the
 * document a client reads and the permit-list the server enforces cannot disagree about what is
 * permitted. A list the spec omits gets no parameter, mirroring `defineJsonApiQuery`: an endpoint
 * that permits no sorting does not advertise `sort`.
 *
 * **Its input is the wire and its output is the guarded query**, because it pipes through
 * `defineJsonApiQuery(spec)`. So a route hands this to `request.query` and reads a typed
 * `GuardedJsonApiQuery` back - there is no second call to remember, and therefore no way to read the
 * query while skipping the permit-list. Refusals leave as the `JsonApiError` the parser raises, which
 * the transport's error handler already renders.
 *
 * The **input** side is deliberately a loose map of strings: `renderJsonApiQuery` writes the filter
 * family under positional labels (`filter[f0][condition][path]`, `f1`, ...) that no fixed shape can
 * enumerate, and a strict object drops what it does not name - which for `filter` means every row
 * instead of the matching ones. Naming the parameters is what the document needs; refusing them is
 * the parser's job, one step later in the same pipe.
 *
 * Pair it with `renderJsonApiQuery` on the calling side: what that renders is what this accepts.
 *
 * @param spec - the same declaration handed to {@link defineJsonApiQuery}
 */
export function jsonApiQuerySchema<FilterItem extends ZodType>(
  spec: JsonApiQuerySpec<FilterItem> & { filterItem: FilterItem },
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedJsonApiQuery<ReturnType<FilterItem['parse']>>>>;
export function jsonApiQuerySchema(
  spec?: JsonApiQuerySpec,
): z.ZodPipe<z.ZodObject, z.ZodTransform<GuardedJsonApiQuery<unknown>>>;
export function jsonApiQuerySchema(spec: JsonApiQuerySpec = {}) {
  const { defaultLimit = 20, maxLimit = 100 } = spec;
  const shape: Record<string, z.ZodOptional<z.ZodString>> = {
    'page[offset]': param('Zero-based record offset.'),
    'page[limit]': param(`Page size (1-${maxLimit}, default ${defaultLimit}).`),
  };

  const sortable = spec.sortable ?? [];
  if (sortable.length > 0) {
    shape['sort'] = param(
      'Comma-separated sort fields; a leading `-` sorts descending. ' +
        `Permitted: \`${listing(sortable)}\`.`,
    );
  }

  const filterable = Object.entries(spec.filterable ?? {}).filter(
    (entry): entry is [string, FilterableField] => entry[1] !== undefined,
  );
  if (filterable.length > 0) {
    // One parameter for the whole family: its keys are positional, so the permitted pairs are stated
    // here rather than enumerated as parameters that would not match what a caller actually sends.
    shape['filter'] = param(
      'Filter conditions, as `filter[<label>][condition][path|operator|value]`. Permitted: ' +
        filterable
          .map(([field, { operators }]) => `\`${field}\` (${operators.join(', ')})`)
          .join(', ') +
        '.',
    );
  }

  for (const [type, names] of Object.entries(spec.fields ?? {})) {
    shape[`fields[${type}]`] = param(
      `Comma-separated attributes of \`${type}\` to return. Permitted: \`${listing(names)}\`.`,
    );
  }

  const include = spec.include ?? [];
  if (include.length > 0) {
    shape['include'] = param(
      `Comma-separated relationship paths to compound into \`included\`. Permitted: \`${listing(include)}\`.`,
    );
  }

  return z.looseObject(shape).transform((raw) => defineJsonApiQuery(spec).parse(raw));
}
