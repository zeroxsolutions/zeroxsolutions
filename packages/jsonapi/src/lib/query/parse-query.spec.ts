import { parsePagination } from './pagination.js';
import { parseJsonApiQuery } from './parse-query.js';
import { parseSort } from './sort.js';

describe('parseSort', () => {
  it('maps a leading `-` to descending and bare fields to ascending, preserving order', () => {
    expect(parseSort('-createdAt,name')).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
  });

  it('returns an empty list for an absent sort', () => {
    expect(parseSort(undefined)).toEqual([]);
  });
});

describe('parsePagination', () => {
  it('reads page[offset]/page[limit] and clamps the limit to maxLimit', () => {
    expect(parsePagination({ 'page[offset]': '20', 'page[limit]': '999' }, { maxLimit: 100 })).toEqual({
      offset: 20,
      limit: 100,
    });
  });

  it('falls back to defaults on missing or non-numeric values', () => {
    expect(parsePagination({ 'page[limit]': 'abc' })).toEqual({ offset: 0, limit: 20 });
  });
});

describe('parseJsonApiQuery', () => {
  it('translates page/sort/filter/fields/include into the house vocabulary', () => {
    const query = parseJsonApiQuery({
      'page[offset]': '10',
      'page[limit]': '5',
      sort: '-createdAt',
      filter: JSON.stringify([{ field: 'gradeLevel', operator: 'gte', value: 3 }]),
      'fields[students]': 'displayName,gradeLevel',
      include: 'class,enrollments',
    });

    expect(query).toEqual({
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [{ field: 'gradeLevel', operator: 'gte', value: 3 }],
      fields: { students: ['displayName', 'gradeLevel'] },
      include: ['class', 'enrollments'],
    });
  });

  it('rejects a filter that does not decode to an array', () => {
    expect(() => parseJsonApiQuery({ filter: '{"not":"an array"}' })).toThrow();
  });
});
