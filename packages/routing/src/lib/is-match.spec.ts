import { isMatch } from './is-match.js';

describe('isMatch', () => {
  it('is true for a matching path and false otherwise', () => {
    expect(isMatch('/students/:id', '/students/abc')).toBe(true);
    expect(isMatch('/students/:id', '/teachers/abc')).toBe(false);
    expect(isMatch('/home', '/home')).toBe(true);
  });
});
