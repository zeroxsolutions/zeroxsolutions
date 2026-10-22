import { z } from 'zod';
import { extendZodWithTypeId } from './zod.js';
import { encode } from './codec.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';

// It takes the zod instance rather than importing its own: a consumer whose `z` comes from a wrapper
// must patch THAT object, and patching a second copy silently does nothing.
extendZodWithTypeId(z);

describe('z.uuid().typeid()', () => {
  // One declaration, both directions: storage keeps the uuid, the wire only ever carries the TypeID.
  it('decodes an inbound TypeID to its uuid', () => {
    expect(z.uuid().typeid('user').parse(encode('user', UUID))).toBe(UUID);
  });

  it('encodes an outbound uuid to its TypeID', () => {
    expect(z.encode(z.uuid().typeid('user'), UUID)).toBe(encode('user', UUID));
  });

  it('fails a malformed id', () => {
    expect(z.uuid().typeid('user').safeParse('not-a-typeid').success).toBe(false);
  });

  it('fails a mismatched prefix', () => {
    expect(z.uuid().typeid('user').safeParse(encode('wksp', UUID)).success).toBe(false);
  });

  // One cause, one issue: a form listing every issue at a path would show the same mistake twice.
  it.each([
    ['a mismatched prefix', encode('wksp', UUID)],
    ['a malformed id', 'not-a-typeid'],
  ])('reports %s once', (_, input) => {
    expect(z.uuid().typeid('user').safeParse(input).error?.issues).toHaveLength(1);
  });

  // A well-formed prefix with a suffix that is no base32 uuid: the prefix check alone would pass it.
  it('fails a valid prefix carrying a suffix that decodes to nothing', () => {
    expect(z.uuid().typeid('user').safeParse('user_notavalidsuffix').success).toBe(false);
  });

  it('fails, rather than throws, a suffix whose bits spell no uuid', () => {
    expect(z.uuid().typeid('user').safeParse('user_01k6bq5n9xf3yxw2s7d8m4tqc1').success).toBe(false);
  });

  // A whole body travels either way, so a route declares its ids once and both directions follow.
  it('carries an object through in either direction', () => {
    const body = z.object({ id: z.uuid().typeid('user'), name: z.string() });

    const published = z.encode(body, { id: UUID, name: 'n' });

    expect(published).toEqual({ id: encode('user', UUID), name: 'n' });
    expect(body.parse(published)).toEqual({ id: UUID, name: 'n' });
  });

  // What a generated document advertises is the side the client touches - the TypeID, never the uuid.
  it('describes itself to JSON Schema as the prefixed string, not a uuid', () => {
    const rendered = z.toJSONSchema(z.uuid().typeid('user'), { io: 'input', unrepresentable: 'any' }) as {
      type?: string;
      format?: string;
      pattern?: string;
    };

    expect(rendered.type).toBe('string');
    expect(rendered.format).toBeUndefined();
    expect(rendered.pattern).toContain('user_');
  });

  // Getting the two directions the wrong way round is loud: `.parse` hands the wire side a raw uuid.
  it('refuses a raw uuid, so publishing through the decode direction cannot leak one', () => {
    const body = z.object({ id: z.uuid().typeid('user'), name: z.string() });

    expect(body.safeParse({ id: UUID, name: 'n' }).success).toBe(false);
  });

  // A discarded receiver would drop a description, a `.meta()` or a `.default()` and say nothing.
  it('keeps what the receiver declared on the uuid side', () => {
    const chained = z.uuid().describe('the class id').typeid('class');

    expect(z.toJSONSchema(chained, { io: 'output', unrepresentable: 'any' })).toMatchObject({
      description: 'the class id',
    });
  });
});

describe('extendZodWithTypeId', () => {
  it('is idempotent, so a second consumer importing it changes nothing', () => {
    const first = z.uuid().typeid('user');
    extendZodWithTypeId(z);

    expect(z.encode(z.uuid().typeid('user'), UUID)).toBe(z.encode(first, UUID));
  });
});
