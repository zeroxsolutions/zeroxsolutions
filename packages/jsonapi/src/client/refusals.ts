import type { ErrorObject } from '@zeroxsolutions/response';
import { ResponseError } from './response-error.js';

/** One error object of a refused write: the `source.pointer` it names, or null, and what the caller draws for it. */
export interface Refused<V> {
  readonly pointer: string | null;
  readonly view: V;
}

/**
 * Every error object of a refused write, in the order the server sent them, each with the `source.pointer` it
 * names, or null where it names none, and what `viewOf` makes of it. A failure that is no refusal, such as a
 * request that never arrived or an answer carrying no error object, is one `failed` pointing at nothing.
 *
 * @param error - what the write threw; a {@link ResponseError} carries the error document
 * @param viewOf - what the caller draws for one error object, whose code may be one the caller does not know
 * @param failed - what the caller draws for the general failure
 * @example
 * const refused = refusalsOf(error, ({ code }) => keyOf(code), 'errors.failed');
 */
export function refusalsOf<V>(error: unknown, viewOf: (refused: ErrorObject) => V, failed: V): readonly Refused<V>[] {
  const errors = error instanceof ResponseError ? (error.body?.errors ?? []) : [];
  if (errors.length === 0) return [{ pointer: null, view: failed }];

  return errors.map((refused) => ({ pointer: refused.source?.pointer ?? null, view: viewOf(refused) }));
}

/**
 * Where each refusal of a write is drawn: what `drawnOf` makes of it under every field `fieldOf` holds for its
 * pointer, the first of several on one field, and everything else above the fields, in the order sent.
 *
 * A pointer names a value in the request document the form built from its fields (JSON:API 1.1, Error Objects),
 * so the map from pointer to field is the form's. A pointer naming a member two fields write, such as a position
 * whole, names both. A pointer the map does not hold, or none, names no field; `/data/attributes` is such a
 * pointer, because a refusal of a member an update left out points at its parent.
 *
 * @param refused - one entry per error object of the refusal, in the order sent, each carrying its pointer
 * @param fieldOf - the form's field, or fields, each pointer of its request document names
 * @param drawnOf - what is drawn for one refusal
 * @example
 * const { fields, above } = refusalsByField(refused, FIELD_OF_POINTER, ({ view }) => view);
 */
export function refusalsByField<R extends { readonly pointer: string | null }, F extends string, D>(
  refused: readonly R[],
  fieldOf: Readonly<Record<string, F | readonly F[]>>,
  drawnOf: (refusal: R) => D,
): { readonly fields: Partial<Record<F, D>>; readonly above: readonly D[] } {
  const fields: Partial<Record<F, D>> = {};
  const above: D[] = [];

  for (const refusal of refused) {
    const { pointer } = refusal;
    const drawn = drawnOf(refusal);
    const named = pointer !== null && Object.hasOwn(fieldOf, pointer) ? fieldOf[pointer] : undefined;
    const held = named === undefined ? [] : typeof named === 'string' ? [named] : named;

    if (held.length === 0) above.push(drawn);
    else for (const field of held) fields[field] ??= drawn;
  }

  return { fields, above };
}
