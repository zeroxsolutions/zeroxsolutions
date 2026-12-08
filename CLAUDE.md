# CLAUDE.md

House libraries for the zeroxsolutions platform. Seventeen published packages, no deployables.

## Test runner and gate

One runner: **vitest**, via `@nx/vitest`, the runner AffiTrack (the only consumer) also uses. Four
gate targets - `lint typecheck build test` - which the pull-request gate runs over the projects a
change reaches; `.husky/pre-push` runs the first two and leaves `build` and `test` to it. `typecheck` is the
one that reads a spec file: the lib build excludes `*.spec.ts` and the runner's transpiler strips
types without checking them, so without it a type error in a spec passes every check this repo runs.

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

**A clean tree is not a clean `dist`, and renaming a source file is where the two part.** `tsc --build`
writes outputs and never removes orphaned ones, so a renamed module leaves its old `.js`/`.d.ts` behind
and every later release carries them. `typeid@0.2.0` shipped `dist/lib/typeid-zod.js` - the deleted
implementation, still exporting the `typeIdSchema` that same release announced as removed. The
`exports` map made it unreachable, which is why nothing failed; `0.2.1` is the same code after
`rm -rf dist`. So delete `dist` before releasing a package whose files moved, and read the file count
in the tarball listing - it is the one place the orphans show.

**`--dry-run` does not tell you which packages will publish.** It writes no version bump, so every
project reports "skipped, vX already published" - which reads as "not in this release" and means
only "the version file has not moved". Read the _versioning_ half of its output instead.

Two things widen a release past the package you changed, and the versioning half is where both show
up:

- **A bump fans out to dependents.** A `http-query` release bumps `db`, which depends on it.
- **A release-triggering commit that also touches a file outside every project is attributed to
  every project.** `fix(db)` commits confined to `packages/db/` bumped db alone; the two that also
  carried `pnpm-lock.yaml` or this file made every package resolve a patch. Keep a `fix`/`feat`
  commit inside its package, or scope the release:
  `nx release patch --projects=@zeroxsolutions/<pkg>`.
- **Scoping the release does not scope the _version_ bump.** `--projects` limits what publishes, not
  what the fan-out versions and tags, so a scoped release can tag a dependent it never pushed to the
  registry - which is how `db@3.2.6` came to exist as a tag before it existed as a package. Read the
  versioning half, and publish anything it bumped: `nx release publish --projects=<the dependent>`.

**A scopeless `fix!` bumps every package it touched, and only one of them broke.** `eef5e7a`
("send and accept only the two fields a subscribe needs") carries no scope and changes files under
both `packages/realtime/` and `packages/realtime-client/`, and nx resolves a commit's type per
project from the files it touched - so both projects resolve the breaking bump. Only
`@zeroxsolutions/realtime` earned it: the change is to its wire contract, where
`subscribedTrackSchema` and `localTrackSchema` stopped trimming an undeclared key and started
refusing it. `@zeroxsolutions/realtime-client`'s public API is untouched by that commit and it talks
to a room on either side of the change, so its breaking bump is an artifact of the commit's shape.

The history is pushed, so this is documented rather than rewritten, and there is nothing to fix at
release time: `--projects` does not scope a version bump, and the rule directly below forbids the
hand-edit that would look like a repair. Expect the bump, and say in the client's changelog entry
that the breaking note beneath it belongs to the other package - a consumer upgrading
`@zeroxsolutions/realtime-client` alone has nothing to change.

**Never move a version by hand, and that includes correcting one.** The tag is where `nx release`
reads the current version from, so a `chore(release)` commit editing `version` publishes something it
never recorded - and the cost lands on the _next_ release rather than that one. `jsonapi@0.7.0` and
`response@0.2.0` both shipped that way: the next release resolved jsonapi from its stale `@0.6.0` tag
and would have written **0.6.1** over the published 0.7.0, on a change that never touched jsonapi.
`--projects=` does not contain it, for the reason directly above. The repair is to record the missing
tag at the commit that shipped that version (`git tag -a '@zeroxsolutions/<pkg>@X.Y.Z' <sha>`), and a
package with _no_ tag at all is the quieter half of the problem, not the safer one: versioning falls
back to the manifest on disk and succeeds, so only the changelog fails and says so.
