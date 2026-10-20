/**
 * The cases every `IImageStore` answers alike, registered into the caller's `describe`. The fake runs them
 * under node and `R2ImageStore` inside workerd over a real bucket, so the fake answers what the bucket does.
 */
import type { IImageStore, StoredImage } from './port.js';

const KEY = 'images/0001/0001.webp';
const OTHER_KEY = 'images/0001/0002.webp';
const COPY_KEY = 'images/0002/0003.webp';

/** The bytes a get answered, failing the case where it answered nothing. */
async function bytesOf(stored: StoredImage | null): Promise<Uint8Array> {
  if (!stored) throw new Error('expected the store to hold the key, and it answered null');
  return new Uint8Array(await new Response(stored.body).arrayBuffer());
}

/** @param subject - an empty store; called once per case */
export function imageStoreCases(subject: () => IImageStore): void {
  it('answers what it put, with its size and a quoted tag', async () => {
    const store = subject();
    const bytes = Uint8Array.of(82, 73, 70, 70);

    await store.put(KEY, { bytes, format: 'image/webp' });
    const stored = await store.get(KEY);

    expect(stored?.size).toBe(4);
    expect(stored?.etag).toMatch(/^".+"$/);
    expect(await bytesOf(stored)).toEqual(bytes);
  });

  it('tags the same bytes alike under two keys, and changed bytes differently', async () => {
    const store = subject();
    await store.put(KEY, { bytes: Uint8Array.of(1, 2, 3), format: 'image/webp' });
    await store.put(OTHER_KEY, { bytes: Uint8Array.of(1, 2, 3), format: 'image/webp' });
    const first = (await store.get(KEY))?.etag;

    expect((await store.get(OTHER_KEY))?.etag).toBe(first);

    await store.put(OTHER_KEY, { bytes: Uint8Array.of(1, 2, 4), format: 'image/webp' });
    expect((await store.get(OTHER_KEY))?.etag).not.toBe(first);
  });

  it('answers null for a key it does not hold', async () => {
    expect(await subject().get(KEY)).toBeNull();
  });

  it('copies an object to a second key byte for byte, leaving the first in place', async () => {
    const store = subject();
    const bytes = Uint8Array.of(82, 73, 70, 70, 9);
    await store.put(KEY, { bytes, format: 'image/webp' });

    expect(await store.copy(KEY, COPY_KEY)).toBe(true);

    expect(await bytesOf(await store.get(COPY_KEY))).toEqual(bytes);
    expect(await store.get(KEY)).not.toBeNull();
  });

  it('answers false and writes nothing when the source key holds no object', async () => {
    const store = subject();

    expect(await store.copy(KEY, COPY_KEY)).toBe(false);
    expect(await store.get(COPY_KEY)).toBeNull();
  });

  it('resolves a delete of nothing', async () => {
    await expect(subject().delete([])).resolves.toBeUndefined();
  });

  it('resolves a delete naming a missing key beside a present one, and removes the present one', async () => {
    const store = subject();
    await store.put(KEY, { bytes: Uint8Array.of(1), format: 'image/webp' });

    await expect(store.delete([OTHER_KEY, KEY])).resolves.toBeUndefined();

    expect(await store.get(KEY)).toBeNull();
  });
}
