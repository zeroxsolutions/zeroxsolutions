# AGENTS.md

House libraries for the zeroxsolutions platform. Seven published packages, no deployables.

## Test runner and gate

One runner: **vitest**, via `@nx/vitest`, the runner AffiTrack (the only consumer) also uses. Four
gate targets - `lint typecheck build test` - in `.husky/pre-commit`. `typecheck` is the one that
reads a spec file: the lib build excludes `*.spec.ts` and the runner's transpiler strips types
without checking them, so without it a type error in a spec passes every check this repo runs.

Adding a project, two things `@nx/vitest:configuration` will not do for you:

- **It emits no `references` entry and has no option for one.** Add
  `{ "path": "./tsconfig.lib.json" }` to the project's `tsconfig.spec.json` or `typecheck` fails
  TS6307 - the spec program cannot see the sources its specs import.
- **Pass `--testEnvironment=node`.** It defaults to `jsdom` and installs it; these are backend
  libraries and none of them wants a DOM.

## Releasing

`nx release` publishes `dist/`, and `dist/` is whatever the last build produced - the **working
tree**, not `HEAD`. So release from a clean tree or the registry gets code that is in no commit.
This is not hypothetical: `db@2.0.4` shipped a change still sitting unstaged, and only a diff of the
published tarball against `HEAD` showed it.

**`--dry-run` does not tell you which packages will publish.** It writes no version bump, so every
project reports "skipped, vX already published" - which reads as "not in this release" and means
only "the version file has not moved". Read the *versioning* half of its output instead.

Two things widen a release past the package you changed, and the versioning half is where both show
up:

- **A bump fans out to dependents.** A `http-query` release bumps `db`, which depends on it.
- **A release-triggering commit that also touches a file outside every project is attributed to
  every project.** `fix(db)` commits confined to `packages/db/` bumped db alone; the two that also
  carried `pnpm-lock.yaml` or `AGENTS.md` made every package resolve a patch. Keep a `fix`/`feat`
  commit inside its package, or scope the release:
  `nx release patch --projects=@zeroxsolutions/<pkg>`.
- **Scoping the release does not scope the *version* bump.** `--projects` limits what publishes, not
  what the fan-out versions and tags, so a scoped release can tag a dependent it never pushed to the
  registry - which is how `db@3.2.6` came to exist as a tag before it existed as a package. Read the
  versioning half, and publish anything it bumped: `nx release publish --projects=<the dependent>`.
