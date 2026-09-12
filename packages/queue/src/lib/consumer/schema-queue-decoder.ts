import type { ZodType } from 'zod';
import type { IQueueDecoder, QueueDecoding } from './port.js';

/**
 * Decodes a queue that carries one shape: a body the schema accepts is decoded into the schema's
 * output, and any other is malformed. It never reports `ignored` - a queue shared by several shapes
 * needs a decoder that reads the type first.
 *
 * An issue keeps only `path` and `code`. zod's `message` renders the refused value into its text
 * (`Unrecognized key: "secretKey"`) and `unrecognized_keys` lists the keys again, so neither is carried.
 */
export class SchemaQueueDecoder<Body> implements IQueueDecoder<Body> {
  constructor(private readonly schema: ZodType<Body>) {}

  decode(body: unknown): QueueDecoding<Body> {
    const parsed = this.schema.safeParse(body);
    if (parsed.success) return { outcome: 'decoded', body: parsed.data };
    return {
      outcome: 'malformed',
      issues: parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), code: issue.code })),
    };
  }
}
