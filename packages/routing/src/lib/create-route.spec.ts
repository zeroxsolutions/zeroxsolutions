import { createDynamicRoute, createStaticRoute } from './create-route.js';

describe('createStaticRoute', () => {
  it('builds its fixed URL and matches only its own pathname', () => {
    const home = createStaticRoute('/home', () => '/home');

    expect(home.build()).toBe('/home');
    expect(home.matcher('/home')).not.toBe(false);
    expect(home.matcher('/elsewhere')).toBe(false);
  });
});

describe('createDynamicRoute', () => {
  it('builds from params and extracts them back out of a path', () => {
    const student = createDynamicRoute<{ id: string }>(
      '/students/:id',
      ({ id }) => `/students/${id}`,
    );

    expect(student.build({ id: 'abc' })).toBe('/students/abc');

    const matched = student.matcher('/students/abc');
    expect(matched && matched.params).toEqual({ id: 'abc' });
    expect(student.matcher('/teachers/abc')).toBe(false);
  });
});
