/**
 * A resource's row codec: the schema that turns a row as the domain holds it into the row the serializer publishes.
 * What a resource declares belongs to `resource.ts`; this module only reads the codec and runs it.
 */
import { z, ZodError, type ZodObject, type ZodType } from 'zod';
import type { Row } from './serialize.js';

/** A row a codec could not encode: a loader answering wire rows, or a domain row the codec does not describe. */
export class RowEncodingError extends Error {
  override readonly name = 'RowEncodingError';
}

/**
 * The object schema on the wire side of a row codec: the codec itself where it is an object schema, whose members
 * may be codecs of their own, or the `in` side of a codec or pipe, followed until an object.
 */
export function wireObjectOf(row: ZodType): ZodObject | undefined {
  if (row instanceof z.ZodObject) return row;
  const def = row.def as { type: string; in?: ZodType };
  return def.type === 'pipe' && def.in ? wireObjectOf(def.in) : undefined;
}

/**
 * @throws Error where the codec's wire side is no object, or declares no `id` or not every attribute the resource
 *   publishes - a relationship's member cannot be checked here, since a relationship reads its row by a function
 */
export function assertRowCodec(type: string, row: ZodType, attributes: ZodObject): void {
  const wire = wireObjectOf(row);
  if (wire === undefined) {
    throw new Error(`The row codec of "${type}" is no object schema, nor a codec whose wire side is one.`);
  }
  if (!('id' in wire.shape)) throw new Error(`The row codec of "${type}" declares no "id".`);
  for (const name of Object.keys(attributes.shape)) {
    if (!(name in wire.shape)) {
      throw new Error(`The row codec of "${type}" declares no "${name}", an attribute of the resource.`);
    }
  }
}

/** The domain id a wire id stands for, through the `id` member of the codec's wire side. */
export function decodeId(row: ZodType, id: string): string {
  // Safe: `assertRowCodec` checked at declaration that the wire side is an object declaring `id`.
  const idSchema = (wireObjectOf(row) as ZodObject).shape['id'] as ZodType;
  return z.decode(idSchema, id) as string;
}

/**
 * Encodes one domain row into the row the serializer publishes, which also drops every member the codec does not
 * declare.
 *
 * @throws RowEncodingError with `refusal` as its message, where the codec refuses the row
 */
export function encodeRow(row: ZodType, domain: unknown, refusal: string): Row {
  try {
    return z.encode(row, domain) as Row;
  } catch (error) {
    if (error instanceof ZodError) throw new RowEncodingError(refusal, { cause: error });
    throw error;
  }
}
