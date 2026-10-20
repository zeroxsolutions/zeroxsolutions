import { z } from 'zod';
import { SchemaQueueDecoder } from './schema-queue-decoder.js';

const sendSchema = z
  .object({
    to: z.email(),
    variables: z.array(z.string()),
    attempt: z.string().transform(Number),
  })
  .strict();

describe('SchemaQueueDecoder', () => {
  it("decodes a body the schema accepts into the schema's output", () => {
    const decoding = new SchemaQueueDecoder(sendSchema).decode({ to: 'mai@example.com', variables: [], attempt: '2' });

    expect(decoding).toEqual({ outcome: 'decoded', body: { to: 'mai@example.com', variables: [], attempt: 2 } });
  });

  it('reports a refused body as malformed, naming each slot by its dot-joined path and code', () => {
    const decoding = new SchemaQueueDecoder(sendSchema).decode({
      to: 'mai@example.com',
      variables: ['a', 7],
      attempt: '2',
    });

    expect(decoding).toEqual({ outcome: 'malformed', issues: [{ path: 'variables.1', code: 'invalid_type' }] });
  });

  it('keeps the refused value out of every issue it reports', () => {
    // zod renders an unrecognized key into the issue's message, and lists it again under `keys`.
    const decoding = new SchemaQueueDecoder(sendSchema).decode({
      to: 'mai@example.com',
      variables: [],
      attempt: '2',
      secretKey: 'hunter2',
    });

    expect(decoding).toEqual({ outcome: 'malformed', issues: [{ path: '', code: 'unrecognized_keys' }] });
    expect(JSON.stringify(decoding)).not.toContain('secretKey');
  });
});
