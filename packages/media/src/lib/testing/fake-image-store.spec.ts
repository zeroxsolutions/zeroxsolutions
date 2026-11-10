import { imageStoreCases } from '../image-store/image-store.testing.js';
import { FakeImageStore } from './fake-image-store.js';

describe('FakeImageStore', () => {
  imageStoreCases(() => new FakeImageStore());

  it('rejects the next put after failNextPut, storing nothing, then stores again', async () => {
    const store = new FakeImageStore();
    store.failNextPut();

    await expect(store.put('a', { bytes: Uint8Array.of(1), format: 'image/webp' })).rejects.toThrow(
      'FakeImageStore refused the put',
    );
    expect(store.objects.size).toBe(0);
    await store.put('a', { bytes: Uint8Array.of(1), format: 'image/webp' });
    expect(store.objects.get('a')).toEqual({ bytes: Uint8Array.of(1), format: 'image/webp' });
  });

  it('rejects the next delete after failNextDelete, deleting nothing', async () => {
    const store = new FakeImageStore();
    await store.put('a', { bytes: Uint8Array.of(1), format: 'image/webp' });
    store.failNextDelete();

    await expect(store.delete(['a'])).rejects.toThrow('FakeImageStore refused the delete');
    expect(store.objects.has('a')).toBe(true);
  });

  it('lists every key a delete was asked for, in order', async () => {
    const store = new FakeImageStore();

    await store.delete(['b', 'a']);
    await store.delete(['c']);

    expect(store.deleted).toEqual(['b', 'a', 'c']);
  });

  it('keeps the format a copy came from', async () => {
    const store = new FakeImageStore();
    await store.put('a', { bytes: Uint8Array.of(1), format: 'image/png' });

    await store.copy('a', 'b');

    expect(store.objects.get('b')?.format).toBe('image/png');
  });
});
