import type { Read } from './read.js';
import { withoutRelation } from './without-relation.js';

describe('withoutRelation', () => {
  it('takes the named relation out of the read and leaves its siblings and columns', () => {
    const options = {
      at: new Date(0),
      read: { columns: ['id'], relations: { reviews: {}, author: { columns: ['name'] } } },
    };
    expect(withoutRelation(options, ['reviews'])).toEqual({
      at: new Date(0),
      read: { columns: ['id'], relations: { author: { columns: ['name'] } } },
    });
  });

  it('follows a path into a relation and leaves every relation on the way', () => {
    const options = { read: { relations: { review: { columns: ['outcome'], relations: { appeals: {} } } } } };
    expect(withoutRelation(options, ['review', 'appeals'])).toEqual({
      read: { relations: { review: { columns: ['outcome'], relations: {} } } },
    });
  });

  it('answers the options unchanged where the read names no relation on the path', () => {
    const options = { read: { relations: { author: {} } } };
    expect(withoutRelation(options, ['reviews'])).toEqual(options);
    expect(withoutRelation(options, ['author', 'reviews'])).toEqual(options);
  });

  it('answers the options unchanged where they hold no read, or are absent', () => {
    const options: { read?: Read; softDeleted?: boolean } = { softDeleted: true };
    expect(withoutRelation(options, ['reviews'])).toEqual(options);
    expect(withoutRelation(undefined, ['reviews'])).toBeUndefined();
  });

  it('leaves the options it was handed as they were', () => {
    const options = { read: { relations: { reviews: {} } } };
    withoutRelation(options, ['reviews']);
    expect(options).toEqual({ read: { relations: { reviews: {} } } });
  });
});
