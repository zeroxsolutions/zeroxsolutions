import type { IUnitOfWork } from './unit-of-work.js';

interface TestRepositories {
  saved: string[];
}

/** The in-memory fake a context uses to unit-test a handler without a database. */
class FakeUnitOfWork implements IUnitOfWork<TestRepositories> {
  readonly repositories: TestRepositories = { saved: [] };
  committed = false;

  async run<T>(work: (repositories: TestRepositories) => Promise<T>): Promise<T> {
    const result = await work(this.repositories);
    this.committed = true;
    return result;
  }
}

describe('IUnitOfWork (FakeUnitOfWork)', () => {
  it('exposes its repositories and commits when the work resolves', async () => {
    const uow = new FakeUnitOfWork();

    const result = await uow.run(async (repositories) => {
      repositories.saved.push('a');
      return repositories.saved.length;
    });

    expect(result).toBe(1);
    expect(uow.committed).toBe(true);
    expect(uow.repositories.saved).toEqual(['a']);
  });

  it('does not commit when the work throws', async () => {
    const uow = new FakeUnitOfWork();

    await expect(
      uow.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(uow.committed).toBe(false);
  });
});
