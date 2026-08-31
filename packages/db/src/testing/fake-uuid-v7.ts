/** Random bits in a v7 layout: it passes a v7 check, and is not time-ordered like a minted id. */
export function fakeUuidV7(): string {
  const block = (length: number): string =>
    Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${block(8)}-${block(4)}-7${block(3)}-8${block(3)}-${block(12)}`;
}
