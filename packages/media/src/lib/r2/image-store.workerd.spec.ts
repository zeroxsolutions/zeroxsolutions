/// <reference types="@cloudflare/workers-types" />
import { env } from 'cloudflare:workers';
import { imageStoreCases } from '../image-store/image-store.testing.js';
import { R2ImageStore } from './image-store.js';

/** The binding the workerd project hands this file. */
const bucket = (env as unknown as { IMAGE_BUCKET: R2Bucket }).IMAGE_BUCKET;

/** Every key the bucket holds, past R2's one-page listing. */
async function allKeys(): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor });
    keys.push(...page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

/** The bucket, counting the deletes it is sent. */
function countingBucket(): { bucket: R2Bucket; deletes: () => number } {
  let deletes = 0;
  const counted = new Proxy(bucket, {
    get(target, property): unknown {
      if (property === 'delete') {
        return (keys: string | string[]) => {
          deletes += 1;
          return target.delete(keys);
        };
      }
      const value = Reflect.get(target, property) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { bucket: counted, deletes: () => deletes };
}

// The pool hands this file one R2 namespace, not one per case, so each case empties it first.
beforeEach(async () => {
  const keys = await allKeys();
  for (let start = 0; start < keys.length; start += 1000) await bucket.delete(keys.slice(start, start + 1000));
});

describe('R2ImageStore over the R2 binding', () => {
  imageStoreCases(() => new R2ImageStore(bucket));

  it('writes the format it was handed as the object content type', async () => {
    await new R2ImageStore(bucket).put('a.png', { bytes: Uint8Array.of(1), format: 'image/png' });

    expect((await bucket.get('a.png'))?.httpMetadata?.contentType).toBe('image/png');
  });

  it('keeps the content type of the object it copied', async () => {
    const store = new R2ImageStore(bucket);
    await store.put('a.png', { bytes: Uint8Array.of(1), format: 'image/png' });

    await store.copy('a.png', 'b.png');

    expect((await bucket.get('b.png'))?.httpMetadata?.contentType).toBe('image/png');
  });

  it('deletes 1001 keys in two calls, the most one R2 delete takes being 1000', async () => {
    const keys = Array.from({ length: 1001 }, (_, index) => `k/${index}`);
    await Promise.all(keys.map((key) => bucket.put(key, Uint8Array.of(1))));
    const { bucket: counted, deletes } = countingBucket();

    await new R2ImageStore(counted).delete(keys);

    expect(await allKeys()).toEqual([]);
    expect(deletes()).toBe(2);
  });

  it('makes no call for an empty delete', async () => {
    const { bucket: counted, deletes } = countingBucket();

    await new R2ImageStore(counted).delete([]);

    expect(deletes()).toBe(0);
  });
});
