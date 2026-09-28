import {
  isInFamily,
  isMemberName,
  MalformedQueryParam,
  parseBracketFamily,
  unprocessableQueryParams,
} from './bracket-params.js';

describe('isMemberName', () => {
  it.each(['a', 'A', '0', 'displayName', 'grade-level', 'grade_level', 'two words', 'ten'])('accepts %p', (name) => {
    expect(isMemberName(name)).toBe(true);
  });

  it('accepts a non-ASCII name, which the standard allows globally', () => {
    expect(isMemberName('ten')).toBe(true);
  });

  it.each([
    ['', 'empty'],
    ['-lead', 'leads with a hyphen'],
    ['trail_', 'ends with an underscore'],
    [' pad', 'leads with a space'],
    ['pad ', 'ends with a space'],
    ['a+b', 'carries a reserved character'],
    ['a.b', 'carries a dot, which separates names rather than being one'],
  ])('refuses %p because it %s', (name) => {
    expect(isMemberName(name)).toBe(false);
  });
});

describe('isInFamily', () => {
  it('accepts the bare base name, which carries zero bracketed segments', () => {
    expect(isInFamily('filter', 'filter')).toBe(true);
  });

  it.each(['filter[]', 'filter[name]', 'filter[a][b]', 'filter[a.b]', 'filter[a][b][c.d]'])('accepts %p', (name) => {
    expect(isInFamily(name, 'filter')).toBe(true);
  });

  it.each([
    ['filter[a', 'an unclosed bracket'],
    ['filter[a]x', 'trailing text outside the brackets'],
    ['filterx', 'a longer name that merely starts with the base'],
    ['filter[-a]', 'an illegal member name inside the brackets'],
    ['filter[a..b]', 'an empty segment between the dots'],
  ])('refuses %p because of %s', (name) => {
    expect(isInFamily(name, 'filter')).toBe(false);
  });
});

describe('unprocessableQueryParams', () => {
  it('accepts every parameter this specification defines', () => {
    expect(
      unprocessableQueryParams([
        'sort',
        'include',
        'filter[name]',
        'filter[a][condition][path]',
        'page[offset]',
        'page[limit]',
        'fields[links]',
      ]),
    ).toEqual([]);
  });

  it('names a parameter outside the specification', () => {
    expect(unprocessableQueryParams(['search'])).toEqual(['search']);
  });

  it('names a near-miss of a reserved parameter rather than treating it as absent', () => {
    expect(unprocessableQueryParams(['fitler[name]', 'sortt'])).toEqual(['fitler[name]', 'sortt']);
  });

  it('refuses a bare `fields`, which addresses no resource type', () => {
    expect(unprocessableQueryParams(['fields'])).toEqual(['fields']);
  });

  it('refuses a custom family the standard would have permitted', () => {
    // `myFilter` is exactly what the standard reserves for a custom family - a legal member name with a non a-z char.
    expect(unprocessableQueryParams(['myFilter[x]'])).toEqual(['myFilter[x]']);
  });
});

describe('unprocessableQueryParams in the page family', () => {
  it.each(['page', 'page[number]', 'page[size]', 'page[offset][x]', 'filter'])('names %p', (name) => {
    expect(unprocessableQueryParams([name])).toEqual([name]);
  });

  it.each(['page[offset]', 'page[limit]', 'filter[name]', 'filter[f0][condition][path]'])('passes %p', (name) => {
    expect(unprocessableQueryParams([name])).toEqual([]);
  });
});

describe('unprocessableQueryParams and a malformed fieldset key', () => {
  it.each(['fields', 'fields[]', 'fields[a][b]', 'fields[a.b]'])('names the malformed fieldset key %p', (name) => {
    expect(unprocessableQueryParams([name])).toEqual([name]);
  });
});

describe('parseBracketFamily', () => {
  it('decomposes one segment', () => {
    expect(parseBracketFamily({ 'filter[status]': 'active' }, 'filter')).toEqual({
      status: 'active',
    });
  });

  it('decomposes the nesting the long form needs', () => {
    expect(
      parseBracketFamily(
        {
          'filter[cheap][condition][path]': 'price',
          'filter[cheap][condition][operator]': 'lt',
          'filter[cheap][condition][value]': '100',
          'filter[cheap][condition][memberOf]': 'any',
          'filter[any][group][conjunction]': 'or',
        },
        'filter',
      ),
    ).toEqual({
      cheap: { condition: { path: 'price', operator: 'lt', value: '100', memberOf: 'any' } },
      any: { group: { conjunction: 'or' } },
    });
  });

  it('ignores parameters outside the family', () => {
    expect(parseBracketFamily({ 'page[limit]': '5', sort: '-name' }, 'filter')).toEqual({});
  });

  it('ignores the bare base name, which addresses nothing within the family', () => {
    expect(parseBracketFamily({ filter: 'x' }, 'filter')).toEqual({});
  });

  it('refuses a key that is both a value and a branch', () => {
    expect(() => parseBracketFamily({ 'filter[a]': '1', 'filter[a][b]': '2' }, 'filter')).toThrow(MalformedQueryParam);
  });

  it('refuses a branch that is also a value, whichever order they arrive in', () => {
    expect(() => parseBracketFamily({ 'filter[a][b]': '2', 'filter[a]': '1' }, 'filter')).toThrow(MalformedQueryParam);
  });

  it('refuses an empty segment, which names nothing', () => {
    expect(() => parseBracketFamily({ 'filter[]': '1' }, 'filter')).toThrow(MalformedQueryParam);
  });
});
