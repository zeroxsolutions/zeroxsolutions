import { untracedSpan } from './untraced-span.js';

describe('untracedSpan', () => {
  it('takes every call a traced span takes, so a caller never branches on a missing span', () => {
    expect(() => {
      untracedSpan.rename('GET /v1/cards/:cardId');
      untracedSpan.setAttribute('http.route', '/v1/cards/:cardId');
      untracedSpan.fail('500');
    }).not.toThrow();
  });
});
