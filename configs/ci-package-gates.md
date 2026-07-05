# CI Package Gates — the deterministic recipe for `pkg-*` / type-resolution / packaging-security rules

These rules are mechanizable but **not lint rules** — they are checks over the built
package + its manifest, so they run as **CI steps / nx targets**, not ESLint. This
recipe is the executable form of, and the source of truth for which of, these slugs
are gated:

| Tool | Rules it gates |
| --- | --- |
| **`publint`** | `pkg-exports-field`, `pkg-files-allowlist`, `pkg-types-field`, `pkg-sideeffects-flag`, `pkg-publishconfig-public`, `pkg-engines-declared`, `module-esm-first`, `module-dual-conditional-exports`, `module-avoid-dual-package-hazard`, `runtime-conditional-exports-multi` |
| **`@arethetypeswrong/cli` (attw)** | `types-arethetypeswrong-ci` (types resolve under every declared condition) |
| **`npm pack --dry-run`** | `security-npm-pack-dryrun`, `deps-no-dev-leakage`, `test-contract-against-tarball`, `pkg-files-allowlist` (proves the tarball contents) |
| **`npm audit` (or `pnpm audit`)** | `security-deps-audit-ci` |
| **manifest scan** | `security-no-postinstall` (no `postinstall`/`preinstall` scripts on a lib) |

> Runs **against the built package**, so it depends on `build` first (`test-against-built-output`).
> A rule flips to `wired?: yes` in `coverage-map.md` only after the step is shown to **fail** on a deliberate violation.

## nx targets (per publishable package `package.json > nx.targets`)

```jsonc
{
  "nx": {
    "targets": {
      // publint — manifest correctness (exports/files/types/sideEffects/…)
      "publint": {
        "executor": "nx:run-commands",
        "dependsOn": ["build"],
        "options": { "cwd": "{projectRoot}", "command": "publint --strict" }
      },
      // attw — the types resolve under node16/nodenext/bundler conditions
      "attw": {
        "executor": "nx:run-commands",
        "dependsOn": ["build"],
        "options": { "cwd": "{projectRoot}", "command": "attw --pack ." }
      },
      // tarball contents — proves the files allowlist + no dev leakage
      "pack:check": {
        "executor": "nx:run-commands",
        "dependsOn": ["build"],
        "options": { "cwd": "{projectRoot}", "command": "npm pack --dry-run" }
      }
    }
  }
}
```

Invoke by the **scoped** project name and sweep the workspace:

```bash
nx run-many -t publint attw pack:check          # every publishable package
nx publint @scope/<pkg>                          # one package
```

## Workspace-level checks (root `package.json` scripts / CI job)

```jsonc
{
  "scripts": {
    "audit:ci": "pnpm audit --audit-level=high",              // security-deps-audit-ci
    "no-postinstall": "node ./tools/assert-no-install-scripts.mjs"  // security-no-postinstall
  }
}
```

`assert-no-install-scripts.mjs` fails if any publishable `package.json` declares a
`preinstall`/`install`/`postinstall` script — an install-time RCE surface a library
should never carry.

## CI wiring (the gate)

```yaml
# .github/workflows/ci.yml — after install + build
- run: pnpm nx run-many -t build
- run: pnpm nx run-many -t lint typecheck test        # the ESLint/tsconfig layers
- run: pnpm nx run-many -t publint attw pack:check     # this recipe (P-tier)
- run: pnpm run audit:ci && pnpm run no-postinstall     # security C-tier
```

Peer tools (dev deps at the workspace root): `publint`, `@arethetypeswrong/cli`.

## Honesty note — what this recipe does NOT auto-gate

The remaining `release-*` rules (`release-changesets-workflow`, `release-provenance`,
`release-branch-protection`, `release-renovate-dependabot`, …) are **process/config**,
gated by *having the workflow/settings in place*, not by a command in this recipe. They
are marked in `coverage-map.md` as `C` and flip to `wired?: yes` per repo only when the
corresponding workflow/branch-protection actually exists — not by shipping this file.
