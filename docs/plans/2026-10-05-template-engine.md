# The template engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish `@zeroxsolutions/template@0.1.0`: the token grammar, the SMS render and an email renderer a product themes, overrides per block and layout, and extends with block types.

**Architecture:** One new package, `packages/template`, with four entries:

- `.` is the token grammar, interpolation, redaction and display width.
- `./sms` is the SMS render and its segment measure.
- `./email` is the block definitions, the render context, the default blocks and layout, and `createEmailRenderer`.
- `./email/testing` is `checkEmailRenderer`.

The code under `.` and `./sms` moves from travel's `packages/notification` with its specs. `./email` is new code that draws the `Mail` frame of `travel.pen`.

**Tech Stack:** TypeScript (nodenext, strict, es2022), zod 4 (peer), `get-east-asian-width` 1.6.0, vitest via `@nx/vitest`, nx 23.

**Spec:** `docs/specs/2026-10-05-template-engine-design.md`

## Global Constraints

- The package imports no framework, no database, no `@zeroxsolutions/cosmic` and nothing of travel's.
- `zod` is a peer at `^4.3.6` and a dev dependency at `^4.3.6`, as in `query`, `queue` and `server`.
- `get-east-asian-width` is a dependency at `1.6.0`.
- `@zeroxsolutions/mail` and `@zeroxsolutions/sms` neither import nor are imported by this package.
- The package exports no default theme.
- Every theme colour is a `#rrggbb` or `#rrggbbaa` literal, checked when the renderer is composed.
- A block renderer reaches a value only through `RenderContext`. `ctx.html` escapes every value, and `ctx.text` escapes none.
- A link comes only from `ctx.href`. It answers only for a template that is exactly one token, declared `url`, whose value starts `http:`, `https:` or `mailto:`.
- `RenderedBlock` has no optional field, so every block returns both arms.
- A render never throws on stored content: malformed content degrades to empty.
- The frame around the body is the "layout". The word "shell" appears nowhere in the package.
- Every text the package writes is plain ASCII.
- The release is `0.1.0`, `--access public` on first publish, cut with `--from` set.

## Review Focus

1. A url variable whose value is `javascript:alert(1)`. A person expects no link at all: an empty href and a `problems` entry. Task 3 pins it.
2. A columns block stored inside another columns block's lane, which a write path that skipped validation could leave. A person expects the inner one skipped with a problem, not rendered two levels deep. Task 5 pins it.
3. A stored block whose `type` this renderer does not know, such as a type a newer release added. A person expects the rest of the mail to render and the unknown block reported. Task 5 pins it.
4. A theme font family carrying `"` or `;`, which would close the `style` attribute it is written into. A person expects composition to refuse it. Task 3 pins it.
5. A subject or preheader holding `<` or a token whose value does. A person expects the inbox line to read as typed, and the `<title>` and hidden preheader to be escaped. Task 5 pins it.

---

## File structure

```
packages/template/
  package.json  README.md  eslint.config.mjs  tsconfig.json  tsconfig.lib.json  tsconfig.spec.json  vitest.config.mts
  src/index.ts                                   the `.` entry
  src/lib/variables/variable-tokens.ts (+spec)   moved
  src/lib/variables/interpolate.ts (+spec)       moved, renamed from interpolate-variables.ts
  src/lib/variables/redact.ts (+spec)            moved, spec new
  src/lib/variables/variable-type.ts             moved
  src/lib/variables/variables.ts                 the `Variables` type
  src/lib/text/display-width.ts (+spec)          moved
  src/lib/sms/index.ts                           the `./sms` entry
  src/lib/sms/measure.ts (+spec)                 moved: sms-segments.ts and constants/sms-segment.ts
  src/lib/sms/render.ts (+spec)                  moved: render-sms.ts
  src/lib/email/index.ts                         the `./email` entry
  src/lib/email/block.ts                         EmailBlock, BlockDefinition, defineBlock, RenderContext types
  src/lib/email/theme.ts (+spec)                 EmailTheme, assertEmailTheme, EmailThemeInvalid
  src/lib/email/context.ts (+spec)               createRenderContext: html, text, href, lane, problems
  src/lib/email/blocks/shared.ts                 attribute schemas, spacing, styles, row()
  src/lib/email/blocks/{paragraph,button,code,list,callout,divider,columns,html}.ts
  src/lib/email/blocks/index.ts (+spec)          defaultBlocks
  src/lib/email/layout.ts (+spec)                EmailLayout, DefaultLayoutProps, defaultLayout
  src/lib/email/renderer.ts (+spec)              createEmailRenderer, BlockTypeCollision
  src/lib/email/testing/index.ts (+spec)         checkEmailRenderer
```

travel's sources are read at commit `e8e189d2`. Every `cp` below is run from the zeroxsolutions root and names the travel checkout as `$TRAVEL`:

```bash
export TRAVEL=~/ZeroXSolutions/travel
git -C "$TRAVEL" rev-parse --short HEAD   # expect e8e189d2 or later; the moved files must match that commit
git -C "$TRAVEL" diff --stat e8e189d2 -- packages/notification/src/lib/utils packages/notification/src/lib/constants/sms-segment.ts packages/notification/src/lib/constants/variable-type.ts
# expect no output: a change since e8e189d2 is ported by hand into the moved file
```

---

### Task 1: The package and its `.` entry

**Files:**

- Create: `packages/template/{package.json,README.md,eslint.config.mjs,tsconfig.json,tsconfig.lib.json,tsconfig.spec.json,vitest.config.mts}`
- Create: `packages/template/src/index.ts`
- Create: `packages/template/src/lib/variables/{variable-tokens,interpolate,redact,variable-type,variables}.ts`
- Create: `packages/template/src/lib/text/display-width.ts`
- Test: `packages/template/src/lib/variables/{variable-tokens,interpolate,redact}.spec.ts`, `packages/template/src/lib/text/display-width.spec.ts`
- Modify: `tsconfig.json` (root references), `pnpm-lock.yaml`

**Interfaces:**

- Produces: `VARIABLE_TOKEN: RegExp`, `variableTokens(value: unknown): string[]`, `sameVariableTokens(a: unknown, b: unknown): boolean`, `escapeHtml(value: string): string`, `interpolate(template: string, variables: Variables, arm: 'html' | 'text'): string`, `redactVariables<V>(variables: Readonly<Record<string, V>>, nonSensitive: ReadonlySet<string>): Record<string, V | null>`, `VARIABLE_TYPES`, `type VariableType = 'string' | 'duration' | 'url' | 'email'`, `type Variables = Readonly<Record<string, string | null>>`, `displayWidth(value: string): number`.

- [ ] **Step 1: Scaffold the project files, copied from `packages/sms` and renamed**

```bash
mkdir -p packages/template/src/lib/{variables,text,sms,email/blocks,email/testing}
cp packages/sms/{eslint.config.mjs,tsconfig.json,tsconfig.lib.json,tsconfig.spec.json,vitest.config.mts} packages/template/
sed -i '' 's#packages/sms#packages/template#; s#@zeroxsolutions/sms#@zeroxsolutions/template#' packages/template/vitest.config.mts
grep -n "template" packages/template/vitest.config.mts   # expect the cacheDir and the test name
grep -n "tsconfig.lib.json" packages/template/tsconfig.spec.json   # expect the reference CLAUDE.md requires
```

`packages/template/package.json`:

```json
{
  "name": "@zeroxsolutions/template",
  "version": "0.0.0",
  "private": false,
  "type": "module",
  "sideEffects": false,
  "description": "Message templates: the token grammar, an SMS render, and an email renderer a product themes, overrides per block and layout, and extends with block types. Knows nothing of template storage, keys or locales - those stay in the product.",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist", "README.md", "CHANGELOG.md", "!**/*.tsbuildinfo"],
  "exports": {
    "./package.json": "./package.json",
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js", "default": "./dist/index.js" },
    "./sms": {
      "types": "./dist/lib/sms/index.d.ts",
      "import": "./dist/lib/sms/index.js",
      "default": "./dist/lib/sms/index.js"
    },
    "./email": {
      "types": "./dist/lib/email/index.d.ts",
      "import": "./dist/lib/email/index.js",
      "default": "./dist/lib/email/index.js"
    },
    "./email/testing": {
      "types": "./dist/lib/email/testing/index.d.ts",
      "import": "./dist/lib/email/testing/index.js",
      "default": "./dist/lib/email/testing/index.js"
    }
  },
  "dependencies": {
    "get-east-asian-width": "1.6.0",
    "tslib": "^2.3.0"
  },
  "peerDependencies": {
    "zod": "^4.3.6"
  },
  "devDependencies": {
    "zod": "^4.3.6"
  }
}
```

Add `{ "path": "./packages/template" }` to the root `tsconfig.json` `references`, after `./packages/sms`. Then:

```bash
pnpm install
```

- [ ] **Step 2: Move the variable and text sources and their specs**

```bash
N=$TRAVEL/packages/notification/src/lib
cp $N/utils/variable-tokens.ts $N/utils/variable-tokens.spec.ts packages/template/src/lib/variables/
cp $N/utils/interpolate-variables.ts packages/template/src/lib/variables/interpolate.ts
cp $N/utils/interpolate-variables.spec.ts packages/template/src/lib/variables/interpolate.spec.ts
cp $N/utils/redact-variables.ts packages/template/src/lib/variables/redact.ts
cp $N/constants/variable-type.ts packages/template/src/lib/variables/variable-type.ts
cp $N/utils/display-width.ts $N/utils/display-width.spec.ts packages/template/src/lib/text/
cd packages/template/src/lib/variables
sed -i '' 's/interpolateVariables/interpolate/g; s#./interpolate-variables.js#./interpolate.js#' interpolate.ts interpolate.spec.ts
sed -i '' 's/^function escapeHtml/export function escapeHtml/' interpolate.ts
cd -
grep -rn "interpolateVariables\|interpolate-variables\|\.\./constants\|\.\./db" packages/template/src   # expect no output
```

`packages/template/src/lib/variables/variables.ts`:

```ts
/** A send's values by variable name; `null` is a value a stored send redacted, and fills as empty. */
export type Variables = Readonly<Record<string, string | null>>;
```

In `interpolate.ts`, replace the parameter type `Readonly<Record<string, string | null>>` with `Variables`, imported from `./variables.js`.

- [ ] **Step 3: Write the redaction spec, which travel never had**

`packages/template/src/lib/variables/redact.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { redactVariables } from './redact.js';

describe('redactVariables', () => {
  it('keeps a value its template declares non-sensitive', () => {
    expect(redactVariables({ name: 'Mai' }, new Set(['name']))).toEqual({ name: 'Mai' });
  });

  it('keeps the key and drops the value of every other variable', () => {
    expect(redactVariables({ name: 'Mai', code: '123456' }, new Set(['name']))).toEqual({ name: 'Mai', code: null });
  });

  it('drops a value the template no longer declares at all', () => {
    expect(redactVariables({ retired: 'x' }, new Set())).toEqual({ retired: null });
  });
});
```

- [ ] **Step 4: Write the `.` entry**

`packages/template/src/index.ts`:

```ts
/** Message templates: the token grammar every channel shares, interpolation and its html escape, redaction, display width. */
export { escapeHtml, interpolate } from './lib/variables/interpolate.js';
export { redactVariables } from './lib/variables/redact.js';
export { sameVariableTokens, VARIABLE_TOKEN, variableTokens } from './lib/variables/variable-tokens.js';
export { VARIABLE_TYPES, type VariableType } from './lib/variables/variable-type.js';
export type { Variables } from './lib/variables/variables.js';
export { displayWidth } from './lib/text/display-width.js';
```

`packages/template/README.md` gets its sections in Task 7. For now write the title and one line:

```md
# @zeroxsolutions/template

Message templates: the token grammar, an SMS render, and an email renderer a product themes and extends.
```

- [ ] **Step 5: Run the gate for the project**

Run: `npx nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: all four pass. The moved specs keep their cases: `interpolate` 5, `variableTokens` and `sameVariableTokens` as in travel, `displayWidth` as in travel, `redactVariables` 3.

- [ ] **Step 6: Commit**

```bash
git add packages/template tsconfig.json pnpm-lock.yaml
git commit -m "feat(template): add the package and the token grammar every channel shares"
```

---

### Task 2: The `./sms` entry

**Files:**

- Create: `packages/template/src/lib/sms/{measure,render,index}.ts`
- Test: `packages/template/src/lib/sms/{measure,render}.spec.ts`

**Interfaces:**

- Consumes: `interpolate`, `variableTokens`, `Variables` (Task 1).
- Produces: `SMS_SEGMENT_UNITS`, `type SmsEncoding`, `interface SmsMeasure { encoding: SmsEncoding; units: number }`, `measureSms(text: string): SmsMeasure`, `fitsOneSmsSegment(measure: SmsMeasure): boolean`, `interface RenderedSms { text; measure; fitsOneSegment; missing: string[] }`, `renderSms(body: string, variables: Variables): RenderedSms`.

- [ ] **Step 1: Move the SMS sources and specs**

```bash
N=$TRAVEL/packages/notification/src/lib
S=packages/template/src/lib/sms
cp $N/utils/sms-segments.ts $S/measure.ts
cp $N/utils/sms-segments.spec.ts $S/measure.spec.ts
cp $N/utils/render-sms.ts $S/render.ts
cp $N/utils/render-sms.spec.ts $S/render.spec.ts
sed -i '' 's#./sms-segments.js#./measure.js#' $S/measure.spec.ts $S/render.ts
sed -i '' "s#./render-sms.js#./render.js#; s#./interpolate-variables.js#../variables/interpolate.js#; s#./variable-tokens.js#../variables/variable-tokens.js#; s/interpolateVariables/interpolate/g" $S/render.ts $S/render.spec.ts
```

In `measure.ts`, replace `import { SMS_SEGMENT_UNITS, type SmsEncoding } from '../constants/index.js';` with the three declarations of travel's `constants/sms-segment.ts` minus `SMS_BODY_MAX_LENGTH`, which is the size of travel's column:

```ts
/**
 * What one SMS segment holds in each encoding a carrier reads: 160 GSM-7 units, or 70 UTF-16 units once
 * any character leaves ASCII.
 */
export const SMS_SEGMENT_UNITS = { gsm7: 160, ucs2: 70 } as const;

/** One of the two encodings, keyed as {@link SMS_SEGMENT_UNITS} keys them. */
export type SmsEncoding = keyof typeof SMS_SEGMENT_UNITS;
```

In `render.ts`, type the `variables` parameter as `Variables`, imported from `../variables/variables.js`.

```bash
grep -rn "constants/\|interpolateVariables\|eSMS adapter" packages/template/src/lib/sms
```

Expect only the `isAscii` docblock that names the eSMS adapter. Reword it to "the test a carrier's unicode flag is decided by". This package names no provider.

- [ ] **Step 2: Write the entry**

`packages/template/src/lib/sms/index.ts`:

```ts
/** An SMS template's render: the body filled on the text arm, and what it costs a carrier. */
export { fitsOneSmsSegment, measureSms, SMS_SEGMENT_UNITS, type SmsEncoding, type SmsMeasure } from './measure.js';
export { renderSms, type RenderedSms } from './render.js';
```

- [ ] **Step 3: Run the project's tests**

Run: `npx nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: PASS, with the moved `measureSms` / `fitsOneSmsSegment` and `renderSms` cases.

- [ ] **Step 4: Commit**

```bash
git add packages/template/src/lib/sms
git commit -m "feat(template): render an sms template and measure what it costs"
```

---

### Task 3: The theme and the render context

**Files:**

- Create: `packages/template/src/lib/email/{block,theme,context}.ts`
- Create: `packages/template/src/lib/email/fixtures.fixture.ts`
- Modify: `packages/template/tsconfig.lib.json`, `packages/template/tsconfig.spec.json`
- Test: `packages/template/src/lib/email/{theme,context}.spec.ts`

**Interfaces:**

- Consumes: `escapeHtml`, `interpolate`, `variableTokens`, `Variables`, `VariableType` (Task 1).
- Produces, in `block.ts`:

```ts
export interface EmailBlock<Type extends string = string> {
  readonly id: string;
  readonly type: Type;
  readonly attributes: unknown;
  readonly content: unknown;
  readonly lanes?: readonly (readonly EmailBlock<Type>[])[];
}
export interface RenderedBlock {
  readonly html: string;
  readonly text: string;
}
export type RenderProblemKind =
  | 'variable-missing'
  | 'href-not-url-variable'
  | 'href-scheme-refused'
  | 'unknown-block-type'
  | 'block-nested-too-deep';
export interface RenderProblem {
  readonly blockId: string | null;
  readonly kind: RenderProblemKind;
  readonly name?: string;
}
export interface RenderContext {
  readonly theme: EmailTheme;
  readonly locale: string;
  html(template: string): string;
  text(template: string): string;
  href(template: string): RenderedBlock;
  lane(index: number): RenderedBlock;
}
export interface BlockView<Attributes, Content> {
  readonly id: string;
  readonly attributes: Attributes;
  readonly content: Content;
}
export type BlockRenderer<Attributes, Content> = (
  block: BlockView<Attributes, Content>,
  ctx: RenderContext,
) => RenderedBlock;
export interface BlockSample {
  readonly attributes: unknown;
  readonly content: unknown;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly lanes?: readonly (readonly EmailBlock[])[];
}
export interface BlockDefinition<Type extends string = string, Attributes = unknown, Content = unknown> {
  /* below */
}
export function defineBlock<const Type extends string, Attributes, Content>(
  definition: BlockDefinition<Type, Attributes, Content>,
): BlockDefinition<Type, Attributes, Content>;
```

- Produces, in `theme.ts`: `EmailTheme`, `assertEmailTheme(theme: EmailTheme): void`, `class EmailThemeInvalid extends Error { readonly path: string }`, `fontStack(theme: EmailTheme): string`.
- Produces, in `context.ts`: `interface RenderState { theme; locale; variables: Variables; variableTypes: Readonly<Record<string, VariableType>>; problems: RenderProblem[] }`, `createRenderContext(state: RenderState, blockId: string | null, lane: (index: number) => RenderedBlock): RenderContext`.

- [ ] **Step 0: Give the specs a fixture file the build leaves out**

A spec importing another spec registers that spec's tests a second time, and a fixtures-only file named
`*.spec.ts` fails as a suite with no tests. Add `"src/**/*.fixture.ts"` to `exclude` in
`packages/template/tsconfig.lib.json` and to `include` in `packages/template/tsconfig.spec.json`.

`packages/template/src/lib/email/fixtures.fixture.ts`:

```ts
import type { EmailTheme } from './theme.js';

/** The design's mail frame in hex. */
export const FIXTURE_THEME: EmailTheme = {
  colors: {
    background: '#FFFFFF',
    foreground: '#09090B',
    primary: '#007A55',
    primaryForeground: '#ECFDF5',
    muted: '#F4F4F5',
    mutedForeground: '#63636D',
    border: '#E4E4E7',
  },
  radius: 10,
  font: { family: 'Inter', fallback: 'Arial, Helvetica, sans-serif' },
};
```

- [ ] **Step 1: Write the failing theme spec**

`packages/template/src/lib/email/theme.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FIXTURE_THEME } from './fixtures.fixture.js';
import { assertEmailTheme, EmailThemeInvalid, fontStack } from './theme.js';

describe('assertEmailTheme', () => {
  it('accepts six- and eight-digit hex colours', () => {
    expect(() =>
      assertEmailTheme({ ...FIXTURE_THEME, colors: { ...FIXTURE_THEME.colors, border: '#FFFFFF1A' } }),
    ).not.toThrow();
  });

  it.each(['oklch(0.5 0.1 165)', 'var(--primary)', '#FFF', 'red'])(
    'refuses %s, which a mail client cannot read',
    (value) => {
      const theme = { ...FIXTURE_THEME, colors: { ...FIXTURE_THEME.colors, primary: value } };
      expect(() => assertEmailTheme(theme)).toThrow(new EmailThemeInvalid('colors.primary'));
    },
  );

  it('refuses a negative or non-finite radius', () => {
    expect(() => assertEmailTheme({ ...FIXTURE_THEME, radius: -1 })).toThrow(EmailThemeInvalid);
    expect(() => assertEmailTheme({ ...FIXTURE_THEME, radius: Number.NaN })).toThrow(EmailThemeInvalid);
  });

  it.each(['Inter";color:red', 'Inter;color:red', 'Inter<'])(
    'refuses a font family %s that would leave its style attribute',
    (family) => {
      expect(() => assertEmailTheme({ ...FIXTURE_THEME, font: { ...FIXTURE_THEME.font, family } })).toThrow(
        new EmailThemeInvalid('font.family'),
      );
    },
  );

  it('writes the family before its fallback', () => {
    expect(fontStack(FIXTURE_THEME)).toBe('Inter, Arial, Helvetica, sans-serif');
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/theme.spec.ts`
Expected: FAIL, `Cannot find module './theme.js'`.

- [ ] **Step 3: Write `theme.ts`**

```ts
/**
 * The design-system values every default block and the default layout paint with, named as shadcn names its
 * tokens. Each is a literal a mail client reads: no client resolves a CSS variable or an `oklch()`, so a
 * product resolves its tokens to hex before handing them over.
 */
export interface EmailTheme {
  readonly colors: {
    readonly background: string;
    readonly foreground: string;
    readonly primary: string;
    readonly primaryForeground: string;
    readonly muted: string;
    readonly mutedForeground: string;
    readonly border: string;
  };
  /** In px. */
  readonly radius: number;
  readonly font: { readonly family: string; readonly fallback: string };
}

/** A theme value a renderer refused when it was composed, named by its path in the theme. */
export class EmailThemeInvalid extends Error {
  constructor(readonly path: string) {
    super(`The email theme's ${path} is not a value a mail client can read`);
    this.name = 'EmailThemeInvalid';
  }
}

const HEX_COLOUR = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A font list holds names, spaces, commas, hyphens and single quotes: nothing that closes a `style="..."`. */
const FONT_LIST = /^[\w ,'-]+$/;

/** @throws {EmailThemeInvalid} for the first value a mail client cannot read, or one that would leave its attribute */
export function assertEmailTheme(theme: EmailTheme): void {
  for (const [name, value] of Object.entries(theme.colors)) {
    if (!HEX_COLOUR.test(value)) throw new EmailThemeInvalid(`colors.${name}`);
  }
  if (!Number.isFinite(theme.radius) || theme.radius < 0) throw new EmailThemeInvalid('radius');
  if (!FONT_LIST.test(theme.font.family)) throw new EmailThemeInvalid('font.family');
  if (!FONT_LIST.test(theme.font.fallback)) throw new EmailThemeInvalid('font.fallback');
}

/** The theme's font as one CSS font-family list, the family first. */
export function fontStack(theme: EmailTheme): string {
  return `${theme.font.family}, ${theme.font.fallback}`;
}
```

- [ ] **Step 4: Write `block.ts`**

```ts
import type { z } from 'zod';
import type { VariableType } from '../variables/variable-type.js';
import type { EmailTheme } from './theme.js';

/**
 * One stored block, as a product reads it back. Its attributes and content are unknown on purpose: a
 * renderer reads them through the block type's own definition, which degrades what it cannot read.
 */
export interface EmailBlock<Type extends string = string> {
  readonly id: string;
  readonly type: Type;
  readonly attributes: unknown;
  /** This locale's text for the block; `{}` for a type that holds none. */
  readonly content: unknown;
  /** A lane-holding block's lanes, each in order; absent on every other type. */
  readonly lanes?: readonly (readonly EmailBlock<Type>[])[];
}

/** One render's two arms. Neither is optional: a mail with no plain-text twin is filed as spam by many receivers. */
export interface RenderedBlock {
  readonly html: string;
  readonly text: string;
}

export type RenderProblemKind =
  | 'variable-missing'
  | 'href-not-url-variable'
  | 'href-scheme-refused'
  | 'unknown-block-type'
  | 'block-nested-too-deep';

/** Something a render filled with empty rather than fail; `blockId` is null for the subject and preheader. */
export interface RenderProblem {
  readonly blockId: string | null;
  readonly kind: RenderProblemKind;
  readonly name?: string;
}

/** The only way a block's text reaches either arm. */
export interface RenderContext {
  readonly theme: EmailTheme;
  readonly locale: string;
  /** The template with every value escaped; the template's own markup is printed as written. */
  html(template: string): string;
  /** The template with every value printed as it is. */
  text(template: string): string;
  /** A link: the value of the one `url` variable `template` names, escaped for the html arm; empty otherwise. */
  href(template: string): RenderedBlock;
  /** A lane-holding block's lane, rendered through the same renderer; empty on any other type. */
  lane(index: number): RenderedBlock;
}

/** What a block's render reads: its attributes and its content, already read through its definition. */
export interface BlockView<Attributes, Content> {
  readonly id: string;
  readonly attributes: Attributes;
  readonly content: Content;
}

export type BlockRenderer<Attributes, Content> = (
  block: BlockView<Attributes, Content>,
  ctx: RenderContext,
) => RenderedBlock;

/**
 * A block of this type as `checkEmailRenderer` renders it. A type that holds text names at least one variable
 * in its content, so the check can see that variable's value reach both arms.
 */
export interface BlockSample {
  readonly attributes: unknown;
  readonly content: unknown;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly lanes?: readonly (readonly EmailBlock[])[];
}

/** One block type: what a write accepts, what a render reads, what a translation replaces, and how it draws. */
export interface BlockDefinition<Type extends string = string, Attributes = unknown, Content = unknown> {
  readonly type: Type;
  /** Strict: a key another type owns is refused. */
  readonly attributes: z.ZodType<Attributes>;
  /** Strict, for a write. */
  readonly content: z.ZodType<Content>;
  /** Lenient, for a render: what it cannot read degrades to empty and never throws. */
  readAttributes(raw: unknown): Attributes;
  readContent(raw: unknown): Content;
  readonly holdsText: boolean;
  /** Whether the block holds lanes of other blocks, one level deep. */
  readonly holdsLanes: boolean;
  /** The content with each sentence replaced by `translateOne`'s answer; what is not a sentence is copied. */
  translate(content: Content, translateOne: (sentence: string) => Promise<string>): Promise<Content>;
  render(block: BlockView<Attributes, Content>, ctx: RenderContext): RenderedBlock;
  readonly sample: BlockSample;
}

/** A block definition, its type literal kept, so a renderer composed with it knows the type by name. */
export function defineBlock<const Type extends string, Attributes, Content>(
  definition: BlockDefinition<Type, Attributes, Content>,
): BlockDefinition<Type, Attributes, Content> {
  return definition;
}
```

`render` and `translate` are method signatures so a `BlockDefinition<'paragraph', A, C>` is assignable to `BlockDefinition` in a list. A property typed as a function is checked contravariantly and is not.

- [ ] **Step 5: Write the failing context spec**

`packages/template/src/lib/email/context.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { RenderProblem } from './block.js';
import { createRenderContext, type RenderState } from './context.js';
import { FIXTURE_THEME } from './fixtures.fixture.js';

function state(overrides: Partial<RenderState> = {}): RenderState {
  return { theme: FIXTURE_THEME, locale: 'en', variables: {}, variableTypes: {}, problems: [], ...overrides };
}

const NO_LANES = () => ({ html: '', text: '' });

describe('createRenderContext', () => {
  it('escapes a value on the html arm and prints it as it is on the text arm', () => {
    const ctx = createRenderContext(state({ variables: { name: '<b>Mai</b>' } }), 'b1', NO_LANES);
    expect(ctx.html('Hi {{name}}')).toBe('Hi &lt;b&gt;Mai&lt;/b&gt;');
    expect(ctx.text('Hi {{name}}')).toBe('Hi <b>Mai</b>');
  });

  it('reports a variable the send did not fill, and fills it empty', () => {
    const problems: RenderProblem[] = [];
    const ctx = createRenderContext(state({ problems, variables: { name: null } }), 'b1', NO_LANES);
    expect(ctx.text('Hi {{name}}, {{city}}')).toBe('Hi , ');
    expect(problems).toEqual([
      { blockId: 'b1', kind: 'variable-missing', name: 'name' },
      { blockId: 'b1', kind: 'variable-missing', name: 'city' },
    ]);
  });

  it('answers a link from a template that is exactly one url variable', () => {
    const ctx = createRenderContext(
      state({ variables: { verify_url: 'https://x.test/v?a=1&b=2' }, variableTypes: { verify_url: 'url' } }),
      'b1',
      NO_LANES,
    );
    expect(ctx.href(' {{verify_url}} ')).toEqual({
      html: 'https://x.test/v?a=1&amp;b=2',
      text: 'https://x.test/v?a=1&b=2',
    });
  });

  it.each([
    ['prose around the token', 'Go to {{verify_url}}', { verify_url: 'url' as const }],
    ['two tokens', '{{a}}{{b}}', { a: 'url' as const, b: 'url' as const }],
    ['a token declared string', '{{name}}', { name: 'string' as const }],
    ['a literal url', 'https://x.test', {}],
  ])('answers no link for %s', (_case, template, variableTypes) => {
    const problems: RenderProblem[] = [];
    const ctx = createRenderContext(
      state({
        problems,
        variableTypes,
        variables: { verify_url: 'https://x.test', a: 'https://a.test', b: 'https://b.test', name: 'Mai' },
      }),
      'b1',
      NO_LANES,
    );
    expect(ctx.href(template)).toEqual({ html: '', text: '' });
    expect(problems.map((problem) => problem.kind)).toEqual(['href-not-url-variable']);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', ' JavaScript:alert(1)'])(
    'answers no link for a url value %s',
    (value) => {
      const problems: RenderProblem[] = [];
      const ctx = createRenderContext(
        state({ problems, variables: { verify_url: value }, variableTypes: { verify_url: 'url' } }),
        'b1',
        NO_LANES,
      );
      expect(ctx.href('{{verify_url}}')).toEqual({ html: '', text: '' });
      expect(problems).toEqual([{ blockId: 'b1', kind: 'href-scheme-refused', name: 'verify_url' }]);
    },
  );

  it('accepts a mailto link', () => {
    const ctx = createRenderContext(
      state({ variables: { support: 'mailto:help@x.test' }, variableTypes: { support: 'url' } }),
      'b1',
      NO_LANES,
    );
    expect(ctx.href('{{support}}').text).toBe('mailto:help@x.test');
  });

  it('reports a url variable with no value as missing', () => {
    const problems: RenderProblem[] = [];
    const ctx = createRenderContext(state({ problems, variableTypes: { verify_url: 'url' } }), 'b1', NO_LANES);
    expect(ctx.href('{{verify_url}}')).toEqual({ html: '', text: '' });
    expect(problems).toEqual([{ blockId: 'b1', kind: 'variable-missing', name: 'verify_url' }]);
  });
});
```

- [ ] **Step 6: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/context.spec.ts`
Expected: FAIL, `Cannot find module './context.js'`.

- [ ] **Step 7: Write `context.ts`**

```ts
import { escapeHtml, interpolate } from '../variables/interpolate.js';
import type { VariableType } from '../variables/variable-type.js';
import { variableTokens } from '../variables/variable-tokens.js';
import type { Variables } from '../variables/variables.js';
import type { RenderContext, RenderedBlock, RenderProblem } from './block.js';
import type { EmailTheme } from './theme.js';

/** What one render shares across its blocks; `problems` collects as the blocks render. */
export interface RenderState {
  readonly theme: EmailTheme;
  readonly locale: string;
  readonly variables: Variables;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly problems: RenderProblem[];
}

/** A template that is one token and nothing else, whitespace around it aside. */
const SINGLE_TOKEN = /^\{\{(\w+)\}\}$/;

/** The schemes a link may carry: a page, or an address to write to. A `javascript:` link runs in a webmail tab. */
const LINK_SCHEME = /^(?:https?:|mailto:)/i;

const NO_LINK: RenderedBlock = { html: '', text: '' };

/** The context one block renders through, reporting into `state.problems` under `blockId`. */
export function createRenderContext(
  state: RenderState,
  blockId: string | null,
  lane: (index: number) => RenderedBlock,
): RenderContext {
  const report = (kind: RenderProblem['kind'], name?: string): void => {
    state.problems.push(name === undefined ? { blockId, kind } : { blockId, kind, name });
  };
  const reportMissing = (template: string): void => {
    for (const name of variableTokens(template)) {
      if (state.variables[name] === undefined || state.variables[name] === null) report('variable-missing', name);
    }
  };
  return {
    theme: state.theme,
    locale: state.locale,
    html(template) {
      reportMissing(template);
      return interpolate(template, state.variables, 'html');
    },
    text(template) {
      reportMissing(template);
      return interpolate(template, state.variables, 'text');
    },
    href(template) {
      const name = SINGLE_TOKEN.exec(template.trim())?.[1];
      if (name === undefined || state.variableTypes[name] !== 'url') {
        report('href-not-url-variable', name);
        return NO_LINK;
      }
      const value = state.variables[name];
      if (value === undefined || value === null) {
        report('variable-missing', name);
        return NO_LINK;
      }
      if (!LINK_SCHEME.test(value.trim())) {
        report('href-scheme-refused', name);
        return NO_LINK;
      }
      return { html: escapeHtml(value), text: value };
    },
    lane,
  };
}
```

The renderer reads both arms of a block's text, so it reports a missing value twice. `createEmailRenderer` (Task 5) dedupes the list before answering.

- [ ] **Step 8: Run both specs**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add packages/template/src/lib/email packages/template/tsconfig.lib.json packages/template/tsconfig.spec.json
git commit -m "feat(template): add the email theme and the context every block renders through"
```

---

### Task 4: The eight default blocks

**Files:**

- Create: `packages/template/src/lib/email/blocks/{shared,paragraph,button,code,list,callout,divider,columns,html,index}.ts`
- Test: `packages/template/src/lib/email/blocks/index.spec.ts`

**Interfaces:**

- Consumes: `defineBlock`, `BlockDefinition`, `RenderContext` (Task 3), `fontStack`, `EmailTheme` (Task 3).
- Produces: `defaultBlocks` (an object keyed by type), `type DefaultBlocks = typeof defaultBlocks`, `type DefaultBlockType = keyof DefaultBlocks`, each `paragraph | button | code | list | callout | divider | columns | html`. Every default renders one `<tr>` per block, so a block list joins into a table body and a lane into its own table.

- [ ] **Step 1: Write the failing spec**

`packages/template/src/lib/email/blocks/index.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { RenderProblem } from '../block.js';
import { createRenderContext, type RenderState } from '../context.js';
import { FIXTURE_THEME } from '../fixtures.fixture.js';
import { defaultBlocks, type DefaultBlockType } from './index.js';

function render(
  type: DefaultBlockType,
  attributes: unknown,
  content: unknown,
  variables: RenderState['variables'] = {},
  variableTypes: RenderState['variableTypes'] = {},
  lanes: { html: string; text: string }[] = [],
) {
  const problems: RenderProblem[] = [];
  const definition = defaultBlocks[type];
  const ctx = createRenderContext(
    { theme: FIXTURE_THEME, locale: 'en', variables, variableTypes, problems },
    'b1',
    (index) => lanes[index] ?? { html: '', text: '' },
  );
  const view = {
    id: 'b1',
    attributes: definition.readAttributes(attributes),
    content: definition.readContent(content),
  };
  return {
    ...(definition.render as (v: typeof view, c: typeof ctx) => { html: string; text: string })(view, ctx),
    problems,
  };
}

describe('the default blocks', () => {
  it('render a paragraph in the theme font and foreground, escaping its value on the html arm only', () => {
    const { html, text } = render('paragraph', {}, { text: 'Hi {{name}},' }, { name: '<Mai>' });
    expect(html).toContain('font-family:Inter, Arial, Helvetica, sans-serif');
    expect(html).toContain('color:#09090B');
    expect(html).toContain('Hi &lt;Mai&gt;,');
    expect(text).toBe('Hi <Mai>,\n\n');
  });

  it('align a paragraph and space it after by its attributes', () => {
    const { html } = render('paragraph', { align: 'center', spaceAfter: 'large' }, { text: 'x' });
    expect(html).toContain('text-align:center');
    expect(html).toContain('padding:0 0 20px');
  });

  it('render a button in the primary colours and radius, its href from the url variable', () => {
    const { html, text } = render(
      'button',
      {},
      { label: 'Verify email', href: '{{verify_url}}' },
      { verify_url: 'https://x.test/v?a=1&b=2' },
      { verify_url: 'url' },
    );
    expect(html).toContain('href="https://x.test/v?a=1&amp;b=2"');
    expect(html).toContain('background:#007A55');
    expect(html).toContain('color:#ECFDF5');
    expect(html).toContain('border-radius:10px');
    expect(html).toContain('display:inline-block');
    expect(text).toBe('Verify email: https://x.test/v?a=1&b=2\n\n');
  });

  it('stretch a full-width button', () => {
    const { html } = render(
      'button',
      { width: 'full' },
      { label: 'Go', href: '{{u}}' },
      { u: 'https://x.test' },
      { u: 'url' },
    );
    expect(html).toContain('display:block');
  });

  it('render a code block large and letter-spaced, filling its value', () => {
    const { html, text } = render('code', {}, { code: '{{code}}' }, { code: '482 913' });
    expect(html).toContain('letter-spacing:4px');
    expect(html).toContain('482 913');
    expect(text).toBe('482 913\n\n');
  });

  it('render a list, one item per text line', () => {
    const { html, text } = render('list', {}, { items: ['One', 'Two {{n}}'] }, { n: '2' });
    expect(html).toContain('<li>One</li><li>Two 2</li>');
    expect(text).toBe('- One\n- Two 2\n\n');
  });

  it('render a callout boxed in the muted colour with a primary edge', () => {
    const { html } = render('callout', {}, { text: 'Road closed' });
    expect(html).toContain('background:#F4F4F5');
    expect(html).toContain('border-left:4px solid #007A55');
  });

  it('render a divider as a rule in the border colour and a blank text line', () => {
    expect(render('divider', {}, {})).toMatchObject({ text: '\n' });
    expect(render('divider', {}, {}).html).toContain('border-top:1px solid #E4E4E7');
  });

  it("render a columns block's lanes at the ratio's own weights", () => {
    const lanes = [
      { html: '<tr><td>L</td></tr>', text: 'L\n' },
      { html: '<tr><td>R</td></tr>', text: 'R\n' },
    ];
    const { html, text } = render('columns', { ratio: [2, 1] }, {}, {}, {}, lanes);
    expect(html).toContain('width="67%"');
    expect(html).toContain('width="33%"');
    expect(text).toBe('L\nR\n');
  });

  it('render nothing for a columns block whose ratio cannot be read', () => {
    expect(render('columns', { ratio: 'x' }, {})).toMatchObject({ html: '', text: '' });
  });

  it('print an html block as written, escaping only its value, and strip its tags for the text arm', () => {
    const { html, text } = render('html', {}, { html: '<p class="x">Hi {{name}}</p>' }, { name: '<b>' });
    expect(html).toContain('<p class="x">Hi &lt;b&gt;</p>');
    expect(text).toBe('Hi <b>\n\n');
  });

  it('degrade content it cannot read to empty rather than throw', () => {
    expect(() => render('paragraph', {}, { text: 42 })).not.toThrow();
    expect(render('list', {}, null).text).toBe('\n\n');
  });

  it('refuse, on a write, an attribute another type owns', () => {
    expect(defaultBlocks.paragraph.attributes.safeParse({ width: 'full' }).success).toBe(false);
    expect(defaultBlocks.button.attributes.safeParse({ width: 'full' }).success).toBe(true);
  });

  it('accept, on a write, the empty attributes every stored block has today', () => {
    for (const type of ['paragraph', 'button', 'code', 'list', 'callout', 'divider', 'html'] as const) {
      expect(defaultBlocks[type].attributes.safeParse({}).success).toBe(true);
    }
  });

  it('require a columns ratio of two to four weights of at most twelve', () => {
    const ratio = (value: unknown) => defaultBlocks.columns.attributes.safeParse({ ratio: value }).success;
    expect(ratio([1, 1])).toBe(true);
    expect(ratio([1])).toBe(false);
    expect(ratio([1, 1, 1, 1, 1])).toBe(false);
    expect(ratio([13, 1])).toBe(false);
    expect(defaultBlocks.columns.attributes.safeParse({}).success).toBe(false);
  });

  it("translate a button's label and copy its href", async () => {
    const translated = await defaultBlocks.button.translate({ label: 'Verify', href: '{{u}}' }, async (s) => `[${s}]`);
    expect(translated).toEqual({ label: '[Verify]', href: '{{u}}' });
  });

  it('translate each list item in order', async () => {
    const seen: string[] = [];
    await defaultBlocks.list.translate({ items: ['a', 'b'] }, async (s) => (seen.push(s), s));
    expect(seen).toEqual(['a', 'b']);
  });

  it('copy a code block and an html block, which hold no sentence', async () => {
    const never = async (): Promise<string> => {
      throw new Error('translated');
    };
    await expect(defaultBlocks.code.translate({ code: '{{c}}' }, never)).resolves.toEqual({ code: '{{c}}' });
    await expect(defaultBlocks.html.translate({ html: '<p>x</p>' }, never)).resolves.toEqual({ html: '<p>x</p>' });
  });

  it('hold text in every type but a divider and a columns block', () => {
    const holding = Object.values(defaultBlocks)
      .filter((d) => d.holdsText)
      .map((d) => d.type);
    expect(holding.sort()).toEqual(['button', 'callout', 'code', 'html', 'list', 'paragraph']);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/blocks`
Expected: FAIL, `Cannot find module './index.js'`.

- [ ] **Step 3: Write `shared.ts`**

```ts
import { z } from 'zod';
import { fontStack, type EmailTheme } from '../theme.js';

/** The longest text one block holds, a button's label and href, and the most items a list holds. */
export const BLOCK_TEXT_MAX_LENGTH = 5000;
export const BUTTON_LABEL_MAX_LENGTH = 200;
export const BUTTON_HREF_MAX_LENGTH = 2000;
export const LIST_MAX_ITEMS = 20;

/** One block's text on a write: present, and bounded. */
export const blockText = z.string().min(1).max(BLOCK_TEXT_MAX_LENGTH);

export const ALIGNS = ['left', 'center', 'right'] as const;
export const SPACES = ['small', 'medium', 'large'] as const;
export type Align = (typeof ALIGNS)[number];
export type Space = (typeof SPACES)[number];

/** The gap under a block, in px. `medium` is the 10px gap the design's mail frame puts between blocks. */
const SPACE_PX: Record<Space, number> = { small: 6, medium: 10, large: 20 };

export const align = z.enum(ALIGNS).optional();
export const spaceAfter = z.enum(SPACES).optional();

/** The monospace list a code block sets its digits in, so each digit takes the same width. */
const MONOSPACE = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace";

/** Body text: 14px in the theme's font and foreground. */
export function textStyle(theme: EmailTheme): string {
  return `font-family:${fontStack(theme)};font-size:14px;line-height:20px;color:${theme.colors.foreground};`;
}

export function monospaceStyle(): string {
  return `font-family:${MONOSPACE};`;
}

/** One block's row: its own cell, aligned and spaced after by its attributes. */
export function row(attributes: { readonly align?: Align; readonly spaceAfter?: Space }, inner: string): string {
  const style = `padding:0 0 ${SPACE_PX[attributes.spaceAfter ?? 'medium']}px;text-align:${attributes.align ?? 'left'};`;
  return `<tr><td style="${style}">${inner}</td></tr>`;
}

/** `schema.parse(raw)`, or `fallback` where `raw` is not that shape. */
export function readOr<T>(schema: z.ZodType<T>, raw: unknown, fallback: T): T {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}
```

- [ ] **Step 4: Write the eight block files**

`blocks/paragraph.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { align, blockText, readOr, row, spaceAfter, textStyle } from './shared.js';

const attributes = z.object({ align, spaceAfter }).strict();
const content = z.object({ text: blockText }).strict();
const lenientContent = z.object({ text: z.string().catch('') });

/** One or more sentences. */
export const paragraph = defineBlock({
  type: 'paragraph',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { text: '' }),
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) {
    return { text: await translateOne(source.text) };
  },
  render({ attributes: a, content: c }, ctx) {
    return {
      html: row(a, `<div style="${textStyle(ctx.theme)}">${ctx.html(c.text)}</div>`),
      text: `${ctx.text(c.text)}\n\n`,
    };
  },
  sample: { attributes: {}, content: { text: 'Hi {{name}},' }, variableTypes: { name: 'string' } },
});
```

`blocks/button.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { fontStack } from '../theme.js';
import { align, BUTTON_HREF_MAX_LENGTH, BUTTON_LABEL_MAX_LENGTH, readOr, row, spaceAfter } from './shared.js';

const attributes = z.object({ align, spaceAfter, width: z.enum(['inline', 'full']).optional() }).strict();
const content = z
  .object({
    label: z.string().min(1).max(BUTTON_LABEL_MAX_LENGTH),
    href: z.string().min(1).max(BUTTON_HREF_MAX_LENGTH),
  })
  .strict();
const lenientContent = z.object({ label: z.string().catch(''), href: z.string().catch('') });

/** A label and a link; the link is a url variable, never a url typed into the block. */
export const button = defineBlock({
  type: 'button',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { label: '', href: '' }),
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) {
    return { label: await translateOne(source.label), href: source.href };
  },
  render({ attributes: a, content: c }, ctx) {
    const { colors, radius } = ctx.theme;
    const href = ctx.href(c.href);
    const full = a.width === 'full';
    const style =
      `display:${full ? 'block' : 'inline-block'};${full ? 'text-align:center;' : ''}` +
      `background:${colors.primary};color:${colors.primaryForeground};font-family:${fontStack(ctx.theme)};` +
      `font-size:14px;font-weight:500;line-height:18px;padding:7px 10px;border-radius:${radius}px;text-decoration:none;`;
    return {
      html: row(a, `<a href="${href.html}" style="${style}">${ctx.html(c.label)}</a>`),
      text: `${ctx.text(c.label)}: ${href.text}\n\n`,
    };
  },
  sample: {
    attributes: {},
    content: { label: 'Verify email', href: '{{verify_url}}' },
    variableTypes: { verify_url: 'url' },
  },
});
```

`blocks/code.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { align, blockText, monospaceStyle, readOr, row, spaceAfter } from './shared.js';

const attributes = z.object({ align, spaceAfter }).strict();
const content = z.object({ code: blockText }).strict();
const lenientContent = z.object({ code: z.string().catch('') });

/** A one-time code, set large and letter-spaced. */
export const code = defineBlock({
  type: 'code',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { code: '' }),
  holdsText: true,
  holdsLanes: false,
  async translate(source) {
    return { ...source };
  },
  render({ attributes: a, content: c }, ctx) {
    const { colors, radius } = ctx.theme;
    const style =
      `display:inline-block;${monospaceStyle()}font-size:24px;font-weight:600;letter-spacing:4px;line-height:32px;` +
      `white-space:pre-wrap;color:${colors.foreground};background:${colors.muted};border-radius:${radius}px;padding:12px 16px;`;
    return { html: row(a, `<div style="${style}">${ctx.html(c.code)}</div>`), text: `${ctx.text(c.code)}\n\n` };
  },
  sample: { attributes: {}, content: { code: '{{code}}' }, variableTypes: { code: 'string' } },
});
```

`blocks/list.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { align, blockText, LIST_MAX_ITEMS, readOr, row, spaceAfter, textStyle } from './shared.js';

const attributes = z.object({ align, spaceAfter }).strict();
const content = z.object({ items: z.array(blockText).min(1).max(LIST_MAX_ITEMS) }).strict();
const lenientContent = z.object({ items: z.array(z.string()).catch([]) });

/** Short bullet lines. */
export const list = defineBlock({
  type: 'list',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { items: [] }),
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) {
    const items: string[] = [];
    // In order rather than at once: a provider limits translations per minute, and twenty parallel calls
    // from one list reach that limit before twenty sequential ones do.
    for (const item of source.items) items.push(await translateOne(item));
    return { items };
  },
  render({ attributes: a, content: c }, ctx) {
    const html = c.items.map((item) => `<li>${ctx.html(item)}</li>`).join('');
    const text = c.items.map((item) => `- ${ctx.text(item)}`).join('\n');
    return {
      html: row(a, `<ul style="margin:0;padding-left:20px;${textStyle(ctx.theme)}">${html}</ul>`),
      text: `${text}\n\n`,
    };
  },
  sample: { attributes: {}, content: { items: ['Day 1: {{place}}'] }, variableTypes: { place: 'string' } },
});
```

`blocks/callout.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { align, blockText, readOr, row, spaceAfter, textStyle } from './shared.js';

const attributes = z.object({ align, spaceAfter }).strict();
const content = z.object({ text: blockText }).strict();
const lenientContent = z.object({ text: z.string().catch('') });

/** One boxed line for a warning. */
export const callout = defineBlock({
  type: 'callout',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { text: '' }),
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) {
    return { text: await translateOne(source.text) };
  },
  render({ attributes: a, content: c }, ctx) {
    const { colors, radius } = ctx.theme;
    const style = `background:${colors.muted};border-left:4px solid ${colors.primary};border-radius:${radius}px;padding:12px 16px;${textStyle(ctx.theme)}`;
    const box = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="${style}">${ctx.html(c.text)}</td></tr></table>`;
    return { html: row(a, box), text: `${ctx.text(c.text)}\n\n` };
  },
  sample: { attributes: {}, content: { text: '{{place}} is closed today.' }, variableTypes: { place: 'string' } },
});
```

`blocks/divider.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { readOr, row, spaceAfter } from './shared.js';

const attributes = z.object({ spaceAfter }).strict();
const content = z.object({}).strict();

/** A rule. It carries no text. */
export const divider = defineBlock({
  type: 'divider',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: () => ({}),
  holdsText: false,
  holdsLanes: false,
  async translate(source) {
    return { ...source };
  },
  render({ attributes: a }, ctx) {
    const rule = `<div style="border-top:1px solid ${ctx.theme.colors.border};font-size:0;line-height:0;">&nbsp;</div>`;
    return { html: row(a, rule), text: '\n' };
  },
  sample: { attributes: {}, content: {}, variableTypes: {} },
});
```

`blocks/columns.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { readOr, row, spaceAfter } from './shared.js';

/** The most lanes, and the heaviest one lane may weigh against its siblings: a twelve-column grid. */
export const MAX_LANES = 4;
const COLUMN_WEIGHT_MAX = 12;

const attributes = z
  .object({ ratio: z.array(z.number().int().positive().max(COLUMN_WEIGHT_MAX)).min(2).max(MAX_LANES), spaceAfter })
  .strict();
const content = z.object({}).strict();
const lenientAttributes = z.object({
  ratio: z.array(z.number().positive()).catch([]),
  spaceAfter: spaceAfter.catch(undefined),
});

/** Lanes side by side, the only block that holds other blocks, one level deep. */
export const columns = defineBlock({
  type: 'columns',
  attributes,
  content,
  readAttributes: (raw) => readOr(lenientAttributes, raw, { ratio: [] }),
  readContent: () => ({}),
  holdsText: false,
  holdsLanes: true,
  async translate(source) {
    return { ...source };
  },
  render({ attributes: a }, ctx) {
    const total = a.ratio.reduce((sum, weight) => sum + weight, 0);
    if (total === 0) return { html: '', text: '' };
    const lanes = a.ratio.map((weight, index) => ({ weight, rendered: ctx.lane(index) }));
    const cells = lanes
      .map(
        ({ weight, rendered }, index) =>
          `<td width="${Math.round((weight / total) * 100)}%" valign="top" style="padding:0 ${index < lanes.length - 1 ? 8 : 0}px 0 0;">` +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rendered.html}</table></td>`,
      )
      .join('');
    const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table>`;
    return { html: row(a, table), text: lanes.map(({ rendered }) => rendered.text).join('') };
  },
  sample: {
    attributes: { ratio: [1, 1] },
    content: {},
    variableTypes: { name: 'string' },
    lanes: [
      [{ id: 'sample-left', type: 'paragraph', attributes: {}, content: { text: 'Left for {{name}}' } }],
      [{ id: 'sample-right', type: 'paragraph', attributes: {}, content: { text: 'Right' } }],
    ],
  },
});
```

`blocks/html.ts`:

```ts
import { z } from 'zod';
import { defineBlock } from '../block.js';
import { blockText, readOr, row, spaceAfter } from './shared.js';

const attributes = z.object({ spaceAfter }).strict();
const content = z.object({ html: blockText }).strict();
const lenientContent = z.object({ html: z.string().catch('') });

/** The authored markup with its tags dropped, for the text arm; dropped before the values are filled, so a value's own `<` survives. */
function withoutTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Raw markup, written once and never translated: the only block an author can break the layout with. */
export const html = defineBlock({
  type: 'html',
  attributes,
  content,
  readAttributes: (raw) => readOr(attributes, raw, {}),
  readContent: (raw) => readOr(lenientContent, raw, { html: '' }),
  holdsText: true,
  holdsLanes: false,
  async translate(source) {
    return { ...source };
  },
  render({ attributes: a, content: c }, ctx) {
    return { html: row(a, ctx.html(c.html)), text: `${ctx.text(withoutTags(c.html))}\n\n` };
  },
  sample: { attributes: {}, content: { html: '<p>Offer for {{name}}</p>' }, variableTypes: { name: 'string' } },
});
```

`blocks/index.ts`:

```ts
import { button } from './button.js';
import { callout } from './callout.js';
import { code } from './code.js';
import { columns } from './columns.js';
import { divider } from './divider.js';
import { html } from './html.js';
import { list } from './list.js';
import { paragraph } from './paragraph.js';

/** The eight block types every renderer knows, keyed by type. */
export const defaultBlocks = { paragraph, button, code, list, callout, divider, columns, html } as const;

export type DefaultBlocks = typeof defaultBlocks;
export type DefaultBlockType = keyof DefaultBlocks;
```

- [ ] **Step 5: Run the spec**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/blocks`
Expected: PASS. If `defineBlock` fails to infer a type literal, the error names the block file. Keep `type:` a string literal, which the `const Type` parameter needs.

- [ ] **Step 6: Typecheck and commit**

Run: `npx nx run-many -t lint typecheck -p @zeroxsolutions/template`
Expected: PASS.

```bash
git add packages/template/src/lib/email/blocks
git commit -m "feat(template): draw the eight default blocks from the design system's tokens"
```

---

### Task 5: The default layout and `createEmailRenderer`

**Files:**

- Create: `packages/template/src/lib/email/{layout,renderer,index}.ts`
- Modify: `packages/template/src/lib/email/fixtures.fixture.ts`
- Test: `packages/template/src/lib/email/{layout,renderer}.spec.ts`

**Interfaces:**

- Consumes: everything Task 3 and Task 4 produce.
- Produces, in `layout.ts`:

```ts
export interface LayoutInput<Props> {
  readonly body: RenderedBlock; readonly subject: string; readonly preheader: string;
  readonly locale: string; readonly theme: EmailTheme; readonly props: Props;
}
export type EmailLayout<Props> = (input: LayoutInput<Props>) => RenderedBlock;
export interface DefaultLayoutProps {
  readonly logo: { readonly url: string; readonly alt: string; readonly width: number };
  readonly footer: readonly string[];
}
export const defaultLayout: EmailLayout<DefaultLayoutProps>;
```

- Produces, in `renderer.ts`:

```ts
export class BlockTypeCollision extends Error {
  readonly type: string;
}
export type BlockOverrides = {
  readonly [K in DefaultBlockType]?: BlockRenderer<AttributesOf<DefaultBlocks[K]>, ContentOf<DefaultBlocks[K]>>;
};
export interface EmailRendererOptions<Props, Extra extends readonly BlockDefinition[]> {
  readonly theme: EmailTheme;
  readonly layout?: EmailLayout<Props>;
  readonly blocks?: BlockOverrides;
  readonly extraBlocks?: Extra;
}
export interface RenderEmailInput<Props> {
  readonly blocks: readonly EmailBlock[];
  readonly subject: string;
  readonly preheader: string | null;
  readonly locale: string;
  readonly variables: Variables;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly layoutProps: Props;
}
export interface RenderedEmail {
  readonly subject: string;
  readonly preheader: string;
  readonly html: string;
  readonly text: string;
  readonly problems: readonly RenderProblem[];
}
export interface EmailRenderer<Type extends string, Props> {
  readonly types: readonly Type[];
  render(input: RenderEmailInput<Props>): RenderedEmail;
  attributesOf(type: Type, raw: unknown): unknown | null; // the strict write check; null where refused
  contentOf(type: Type, raw: unknown): unknown | null;
  holdsText(type: Type): boolean;
  holdsLanes(type: Type): boolean;
  translateContent(type: Type, content: unknown, translateOne: (sentence: string) => Promise<string>): Promise<unknown>;
  sample(type: Type): BlockSample;
}
export function createEmailRenderer<Props = DefaultLayoutProps, const Extra extends readonly BlockDefinition[] = []>(
  options: EmailRendererOptions<Props, Extra>,
): EmailRenderer<DefaultBlockType | Extra[number]['type'], Props>;
export function sameBlockContent(left: unknown, right: unknown): boolean;
```

- [ ] **Step 1: Add the default layout's props to the fixtures**

Append to `packages/template/src/lib/email/fixtures.fixture.ts`, with `import type { DefaultLayoutProps } from './layout.js';` beside the theme import:

```ts
export const FIXTURE_LAYOUT_PROPS: DefaultLayoutProps = {
  logo: { url: 'https://cdn.x.test/logo@2x.png', alt: 'Example', width: 120 },
  footer: ['Example Company Limited, 1 Example Street.', 'Sent because you created an account.'],
};
```

- [ ] **Step 1a: Write the failing layout spec**

`packages/template/src/lib/email/layout.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from './fixtures.fixture.js';
import { defaultLayout } from './layout.js';

function layout(overrides: Partial<Parameters<typeof defaultLayout>[0]> = {}) {
  return defaultLayout({
    body: { html: '<tr><td>BODY</td></tr>', text: 'BODY\n\n' },
    subject: 'Verify your email',
    preheader: '',
    locale: 'en',
    theme: FIXTURE_THEME,
    props: FIXTURE_LAYOUT_PROPS,
    ...overrides,
  });
}

describe('defaultLayout', () => {
  it('puts the body inside a 600px card in the border colour and radius', () => {
    const { html } = layout();
    expect(html).toContain('max-width:600px');
    expect(html).toContain('border:1px solid #E4E4E7');
    expect(html).toContain('border-radius:10px');
    expect(html).toContain('<tr><td>BODY</td></tr>');
  });

  it('puts the logo first, at its width, with its alt text', () => {
    const { html } = layout();
    expect(html.indexOf('logo@2x.png')).toBeLessThan(html.indexOf('BODY'));
    expect(html).toContain('alt="Example"');
    expect(html).toContain('width="120"');
  });

  it('writes each footer line under a rule, 12px in the muted foreground', () => {
    const { html, text } = layout();
    expect(html).toContain('color:#63636D');
    expect(html).toContain('font-size:12px');
    expect(html.indexOf('BODY')).toBeLessThan(html.indexOf('Example Company Limited'));
    expect(text).toBe('BODY\n\nExample Company Limited, 1 Example Street.\nSent because you created an account.');
  });

  it('escapes the subject, the preheader, the logo and the footer it prints', () => {
    const { html } = layout({
      subject: 'A <b>',
      preheader: 'P <i>',
      props: { logo: { url: 'https://x.test/"onerror="x', alt: '<a>', width: 1 }, footer: ['<script>'] },
    });
    expect(html).not.toMatch(/<b>|<i>|<a>|<script>|"onerror="/);
    expect(html).toContain('<title>A &lt;b&gt;</title>');
  });

  it('hides the preheader and writes none when it is empty', () => {
    expect(layout({ preheader: 'Works for 30 minutes' }).html).toContain('display:none');
    expect(layout().html).not.toContain('display:none');
  });

  it('sets the lang attribute from the locale', () => {
    expect(layout({ locale: 'zh-Hans' }).html).toContain('<html lang="zh-Hans">');
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/layout.spec.ts`
Expected: FAIL, `Cannot find module './layout.js'`.

- [ ] **Step 3: Write `layout.ts`**

```ts
import { escapeHtml } from '../variables/interpolate.js';
import type { RenderedBlock } from './block.js';
import { fontStack, type EmailTheme } from './theme.js';

/** What a layout frames: the blocks already rendered, the inbox lines, and the product's own props. */
export interface LayoutInput<Props> {
  readonly body: RenderedBlock;
  readonly subject: string;
  /** Empty where the template has none. */
  readonly preheader: string;
  readonly locale: string;
  readonly theme: EmailTheme;
  readonly props: Props;
}

/** The frame around the body: the document, the 600px table, the preheader, the header and the footer. */
export type EmailLayout<Props> = (input: LayoutInput<Props>) => RenderedBlock;

/** What the default layout prints that only the product knows. */
export interface DefaultLayoutProps {
  /** A hosted PNG at 2x: mail clients render no SVG, and images are off by default, so the alt text is read first. */
  readonly logo: { readonly url: string; readonly alt: string; readonly width: number };
  /** In the send's locale, top to bottom: legal name and address, support address, the notice. */
  readonly footer: readonly string[];
}

const TABLE = 'role="presentation" cellpadding="0" cellspacing="0"';

/** The design's mail frame: a bordered card, the logo top left, the blocks, then the footer lines under a rule. */
export const defaultLayout: EmailLayout<DefaultLayoutProps> = ({ body, subject, preheader, locale, theme, props }) => {
  const { colors, radius } = theme;
  const footer = props.footer
    .map(
      (line) =>
        `<p style="margin:0 0 4px;font-family:${fontStack(theme)};font-size:12px;line-height:17px;color:${colors.mutedForeground};">${escapeHtml(line)}</p>`,
    )
    .join('');
  const logo = `<img src="${escapeHtml(props.logo.url)}" alt="${escapeHtml(props.logo.alt)}" width="${Math.round(props.logo.width)}" style="display:block;border:0;height:auto;" />`;
  const html = [
    '<!doctype html>',
    `<html lang="${escapeHtml(locale)}">`,
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:${colors.background};">`,
    preheader === ''
      ? ''
      : `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>`,
    `<table ${TABLE} width="100%" style="background:${colors.background};"><tr><td align="center" style="padding:24px 12px;">`,
    `<table ${TABLE} width="600" style="width:100%;max-width:600px;background:${colors.background};border:1px solid ${colors.border};border-radius:${radius}px;">`,
    `<tr><td style="padding:16px;"><table ${TABLE} width="100%">`,
    `<tr><td style="padding:0 0 10px;">${logo}</td></tr>`,
    body.html,
    `<tr><td style="padding:10px 0 0;border-top:1px solid ${colors.border};">${footer}</td></tr>`,
    '</table></td></tr></table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('');
  const text = [body.text.trim(), '', ...props.footer].join('\n').trim();
  return { html, text };
};
```

- [ ] **Step 4: Write the failing renderer spec**

`packages/template/src/lib/email/renderer.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineBlock, type EmailBlock } from './block.js';
import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from './fixtures.fixture.js';
import { BlockTypeCollision, createEmailRenderer, sameBlockContent } from './renderer.js';
import { EmailThemeInvalid } from './theme.js';

const itinerary = defineBlock({
  type: 'itinerary',
  attributes: z.object({}).strict(),
  content: z.object({ stops: z.array(z.string().min(1)).min(1) }).strict(),
  readAttributes: () => ({}),
  readContent: (raw) => {
    const parsed = z.object({ stops: z.array(z.string()) }).safeParse(raw);
    return parsed.success ? parsed.data : { stops: [] };
  },
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) {
    return { stops: await Promise.all(source.stops.map(translateOne)) };
  },
  render({ content }, ctx) {
    return {
      html: `<tr><td data-itinerary>${content.stops.map((stop) => ctx.html(stop)).join(' &rarr; ')}</td></tr>`,
      text: `${content.stops.map((stop) => ctx.text(stop)).join(' -> ')}\n\n`,
    };
  },
  sample: { attributes: {}, content: { stops: ['{{from}}', 'Hoi An'] }, variableTypes: { from: 'string' } },
});

const paragraph = (id: string, text: string): EmailBlock => ({
  id,
  type: 'paragraph',
  attributes: {},
  content: { text },
});

function input(
  blocks: readonly EmailBlock[],
  overrides: Partial<Parameters<ReturnType<typeof createEmailRenderer>['render']>[0]> = {},
) {
  return {
    blocks,
    subject: 'Verify your email',
    preheader: null,
    locale: 'en',
    variables: { name: 'Mai', verify_url: 'https://x.test/v' },
    variableTypes: { name: 'string' as const, verify_url: 'url' as const },
    layoutProps: FIXTURE_LAYOUT_PROPS,
    ...overrides,
  };
}

describe('createEmailRenderer', () => {
  it('level 1: paints the default blocks and layout in the theme it is given', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const rendered = renderer.render(
      input([
        paragraph('p1', 'Hi {{name}},'),
        { id: 'b1', type: 'button', attributes: {}, content: { label: 'Verify', href: '{{verify_url}}' } },
      ]),
    );
    expect(rendered.html).toContain('background:#007A55');
    expect(rendered.html).toContain('Hi Mai,');
    expect(rendered.text).toContain('Verify: https://x.test/v');
    expect(rendered.problems).toEqual([]);
  });

  it('refuses a theme a mail client cannot read when it is composed', () => {
    expect(() => createEmailRenderer({ theme: { ...FIXTURE_THEME, radius: -1 } })).toThrow(EmailThemeInvalid);
  });

  it("level 2: replaces one type's render and keeps its write check", () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: {
        button: ({ content }, ctx) => ({
          html: `<tr><td data-own>${ctx.html(content.label)}</td></tr>`,
          text: 'own\n',
        }),
      },
    });
    expect(
      renderer.render(
        input([{ id: 'b1', type: 'button', attributes: {}, content: { label: 'Go', href: '{{verify_url}}' } }]),
      ).html,
    ).toContain('<td data-own>Go</td>');
    expect(renderer.contentOf('button', { label: 'Go' })).toBeNull();
  });

  it("level 2: frames the body in the layout it is given, with that layout's props", () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      layout: ({ body, props }: { body: { html: string; text: string }; props: { brand: string } }) => ({
        html: `<main data-brand="${props.brand}">${body.html}</main>`,
        text: body.text,
      }),
    });
    const rendered = renderer.render({ ...input([paragraph('p1', 'x')]), layoutProps: { brand: 'own' } });
    expect(rendered.html.startsWith('<main data-brand="own">')).toBe(true);
  });

  it('level 3: parses, translates and renders a type the defaults do not have', async () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME, extraBlocks: [itinerary] });
    expect(renderer.types).toContain('itinerary');
    expect(renderer.contentOf('itinerary', { stops: ['Hue'] })).toEqual({ stops: ['Hue'] });
    expect(renderer.contentOf('itinerary', { stops: [] })).toBeNull();
    await expect(
      renderer.translateContent('itinerary', { stops: ['a'] }, async (s) => s.toUpperCase()),
    ).resolves.toEqual({ stops: ['A'] });
    const rendered = renderer.render(
      input([{ id: 'i1', type: 'itinerary', attributes: {}, content: { stops: ['Hue', 'Hoi An'] } }]),
    );
    expect(rendered.text).toContain('Hue -> Hoi An');
  });

  it('refuses an extra type that collides with a default or another extra', () => {
    const clash = defineBlock({ ...itinerary, type: 'paragraph' });
    expect(() => createEmailRenderer({ theme: FIXTURE_THEME, extraBlocks: [clash] })).toThrow(
      new BlockTypeCollision('paragraph'),
    );
    expect(() => createEmailRenderer({ theme: FIXTURE_THEME, extraBlocks: [itinerary, itinerary] })).toThrow(
      BlockTypeCollision,
    );
  });

  it('renders a columns block one level deep and skips one nested in a lane', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const inner: EmailBlock = {
      id: 'c2',
      type: 'columns',
      attributes: { ratio: [1, 1] },
      content: {},
      lanes: [[paragraph('deep', 'deep')], []],
    };
    const outer: EmailBlock = {
      id: 'c1',
      type: 'columns',
      attributes: { ratio: [1, 1] },
      content: {},
      lanes: [[paragraph('l', 'left')], [inner]],
    };
    const rendered = renderer.render(input([outer]));
    expect(rendered.text).toContain('left');
    expect(rendered.text).not.toContain('deep');
    expect(rendered.problems).toContainEqual({ blockId: 'c2', kind: 'block-nested-too-deep' });
  });

  it('renders the rest of the mail around a type it does not know, and reports it', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const rendered = renderer.render(
      input([paragraph('p1', 'kept'), { id: 'x1', type: 'poll', attributes: {}, content: {} }]),
    );
    expect(rendered.text).toContain('kept');
    expect(rendered.problems).toEqual([{ blockId: 'x1', kind: 'unknown-block-type', name: 'poll' }]);
  });

  it('reports a missing value once, though both arms read it', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const rendered = renderer.render(input([paragraph('p1', 'Hi {{city}}')]));
    expect(rendered.problems).toEqual([{ blockId: 'p1', kind: 'variable-missing', name: 'city' }]);
  });

  it('fills the subject and preheader on the text arm, and the layout escapes them', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const rendered = renderer.render(
      input([], {
        subject: 'For {{name}} <3',
        preheader: 'Valid {{expiry}}',
        variables: { name: '<Mai>', expiry: '30 minutes' },
      }),
    );
    expect(rendered.subject).toBe('For <Mai> <3');
    expect(rendered.preheader).toBe('Valid 30 minutes');
    expect(rendered.html).toContain('<title>For &lt;Mai&gt; &lt;3</title>');
  });

  it('answers an empty preheader for a template with none', () => {
    expect(createEmailRenderer({ theme: FIXTURE_THEME }).render(input([])).preheader).toBe('');
  });

  it('answers null from a write check of a type it does not know', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    expect(renderer.contentOf('poll' as 'paragraph', {})).toBeNull();
  });
});

describe('sameBlockContent', () => {
  it('compares content by value, whatever order the keys arrive in', () => {
    expect(sameBlockContent({ label: 'a', href: 'b' }, { href: 'b', label: 'a' })).toBe(true);
    expect(sameBlockContent({ items: ['a', 'b'] }, { items: ['b', 'a'] })).toBe(false);
  });
});
```

- [ ] **Step 5: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/renderer.spec.ts`
Expected: FAIL, `Cannot find module './renderer.js'`.

- [ ] **Step 6: Write `renderer.ts`**

```ts
import type { VariableType } from '../variables/variable-type.js';
import type { Variables } from '../variables/variables.js';
import type { BlockDefinition, BlockRenderer, BlockSample, EmailBlock, RenderedBlock, RenderProblem } from './block.js';
import { defaultBlocks, type DefaultBlocks, type DefaultBlockType } from './blocks/index.js';
import { createRenderContext, type RenderState } from './context.js';
import { defaultLayout, type DefaultLayoutProps, type EmailLayout } from './layout.js';
import { assertEmailTheme, type EmailTheme } from './theme.js';

/** Two definitions of one block type handed to one renderer. */
export class BlockTypeCollision extends Error {
  constructor(readonly type: string) {
    super(`Block type ${type} is defined twice`);
    this.name = 'BlockTypeCollision';
  }
}

type AttributesOf<D> = D extends BlockDefinition<string, infer A, unknown> ? A : never;
type ContentOf<D> = D extends BlockDefinition<string, unknown, infer C> ? C : never;

/** Level 2: a render per default type, each reading that type's own attributes and content. */
export type BlockOverrides = {
  readonly [K in DefaultBlockType]?: BlockRenderer<AttributesOf<DefaultBlocks[K]>, ContentOf<DefaultBlocks[K]>>;
};

export interface EmailRendererOptions<Props, Extra extends readonly BlockDefinition[]> {
  /** Level 1. */
  readonly theme: EmailTheme;
  /** Level 2: the default layout otherwise. */
  readonly layout?: EmailLayout<Props>;
  /** Level 2: replaces the default render of the types it names, and keeps their write checks. */
  readonly blocks?: BlockOverrides;
  /** Level 3: types the defaults do not have. */
  readonly extraBlocks?: Extra;
}

export interface RenderEmailInput<Props> {
  readonly blocks: readonly EmailBlock[];
  readonly subject: string;
  readonly preheader: string | null;
  readonly locale: string;
  readonly variables: Variables;
  /** The template's declarations: only a name declared `url` may fill a link. */
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly layoutProps: Props;
}

export interface RenderedEmail {
  readonly subject: string;
  readonly preheader: string;
  readonly html: string;
  readonly text: string;
  readonly problems: readonly RenderProblem[];
}

/** One composed renderer: the render, and the write checks and translation every caller shares with it. */
export interface EmailRenderer<Type extends string, Props> {
  readonly types: readonly Type[];
  render(input: RenderEmailInput<Props>): RenderedEmail;
  /** The strict write check of a block's attributes; null where refused, or for a type this renderer does not know. */
  attributesOf(type: Type, raw: unknown): unknown | null;
  contentOf(type: Type, raw: unknown): unknown | null;
  holdsText(type: Type): boolean;
  holdsLanes(type: Type): boolean;
  /** @throws a `ZodError` when `content` is not its type's shape, which no stored source text is */
  translateContent(type: Type, content: unknown, translateOne: (sentence: string) => Promise<string>): Promise<unknown>;
  sample(type: Type): BlockSample;
}

const EMPTY: RenderedBlock = { html: '', text: '' };

/** `problems` without a repeat: a block reads its text on both arms, and reports a missing value on each. */
function distinct(problems: readonly RenderProblem[]): RenderProblem[] {
  const seen = new Set<string>();
  return problems.filter((problem) => {
    const key = `${problem.blockId}\u0000${problem.kind}\u0000${problem.name ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The renderer a product composes once and every caller imports: the sender, the preview, the draft edit and
 * the retranslation. A second renderer anywhere is a preview that can disagree with the mail it previews.
 *
 * @throws {EmailThemeInvalid} for a theme value a mail client cannot read
 * @throws {BlockTypeCollision} for an extra type that a default or another extra already defines
 */
export function createEmailRenderer<Props = DefaultLayoutProps, const Extra extends readonly BlockDefinition[] = []>(
  options: EmailRendererOptions<Props, Extra>,
): EmailRenderer<DefaultBlockType | Extra[number]['type'], Props> {
  type Type = DefaultBlockType | Extra[number]['type'];
  const { theme } = options;
  assertEmailTheme(theme);

  const definitions = new Map<string, BlockDefinition>();
  for (const definition of Object.values(defaultBlocks) as BlockDefinition[]) {
    const override = options.blocks?.[definition.type as DefaultBlockType] as unknown as
      | BlockDefinition['render']
      | undefined;
    definitions.set(definition.type, override === undefined ? definition : { ...definition, render: override });
  }
  for (const definition of options.extraBlocks ?? []) {
    if (definitions.has(definition.type)) throw new BlockTypeCollision(definition.type);
    definitions.set(definition.type, definition);
  }
  // Without a layout, `Props` is its default, `DefaultLayoutProps`, which is the default layout's.
  const layout = (options.layout ?? defaultLayout) as EmailLayout<Props>;

  const definitionOf = (type: string): BlockDefinition | undefined => definitions.get(type);

  return {
    types: [...definitions.keys()] as Type[],

    render(input) {
      const problems: RenderProblem[] = [];
      const state: RenderState = {
        theme,
        locale: input.locale,
        variables: input.variables,
        variableTypes: input.variableTypes,
        problems,
      };
      const renderList = (blocks: readonly EmailBlock[], inLane: boolean): RenderedBlock => {
        const parts = blocks.map((block) => renderOne(block, inLane));
        return { html: parts.map((part) => part.html).join(''), text: parts.map((part) => part.text).join('') };
      };
      const renderOne = (block: EmailBlock, inLane: boolean): RenderedBlock => {
        const definition = definitionOf(block.type);
        if (definition === undefined) {
          problems.push({ blockId: block.id, kind: 'unknown-block-type', name: block.type });
          return EMPTY;
        }
        if (inLane && definition.holdsLanes) {
          problems.push({ blockId: block.id, kind: 'block-nested-too-deep' });
          return EMPTY;
        }
        const lanes = block.lanes ?? [];
        const ctx = createRenderContext(state, block.id, (index) =>
          definition.holdsLanes ? renderList(lanes[index] ?? [], true) : EMPTY,
        );
        return definition.render(
          {
            id: block.id,
            attributes: definition.readAttributes(block.attributes),
            content: definition.readContent(block.content),
          },
          ctx,
        );
      };

      const body = renderList(input.blocks, false);
      const inbox = createRenderContext(state, null, () => EMPTY);
      const subject = inbox.text(input.subject);
      const preheader = input.preheader === null ? '' : inbox.text(input.preheader);
      const { html, text } = layout({
        body,
        subject,
        preheader,
        locale: input.locale,
        theme,
        props: input.layoutProps,
      });
      return { subject, preheader, html, text, problems: distinct(problems) };
    },

    attributesOf(type, raw) {
      const parsed = definitionOf(type)?.attributes.safeParse(raw);
      return parsed?.success ? parsed.data : null;
    },
    contentOf(type, raw) {
      const parsed = definitionOf(type)?.content.safeParse(raw);
      return parsed?.success ? parsed.data : null;
    },
    holdsText: (type) => definitionOf(type)?.holdsText ?? false,
    holdsLanes: (type) => definitionOf(type)?.holdsLanes ?? false,
    async translateContent(type, content, translateOne) {
      const definition = definitionOf(type);
      if (definition === undefined) return content;
      return definition.translate(definition.content.parse(content), translateOne);
    },
    sample(type) {
      const definition = definitionOf(type);
      if (definition === undefined) throw new RangeError(`No block type ${type}`);
      return definition.sample;
    },
  };
}

/** Whether two contents hold the same values. A store answers an object's keys in its own order, so order is not compared. */
export function sameBlockContent(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
```

- [ ] **Step 7: Write the `./email` entry**

`packages/template/src/lib/email/index.ts`:

```ts
/** The email renderer: a theme, overridable blocks and layout, and block types a product adds. */
export {
  defineBlock,
  type BlockDefinition,
  type BlockRenderer,
  type BlockSample,
  type BlockView,
  type EmailBlock,
  type RenderContext,
  type RenderedBlock,
  type RenderProblem,
  type RenderProblemKind,
} from './block.js';
export { defaultBlocks, type DefaultBlocks, type DefaultBlockType } from './blocks/index.js';
export { defaultLayout, type DefaultLayoutProps, type EmailLayout, type LayoutInput } from './layout.js';
export {
  BlockTypeCollision,
  createEmailRenderer,
  sameBlockContent,
  type BlockOverrides,
  type EmailRenderer,
  type EmailRendererOptions,
  type RenderedEmail,
  type RenderEmailInput,
} from './renderer.js';
export { assertEmailTheme, EmailThemeInvalid, type EmailTheme } from './theme.js';
```

- [ ] **Step 8: Run the gate**

Run: `npx nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: all pass. The level 2 spec's `blocks.button` reads `content.label` with no cast. If it needs one, `AttributesOf`/`ContentOf` did not infer through the method signatures, and that is the bug to fix, not the spec.

- [ ] **Step 9: Commit**

```bash
git add packages/template/src/lib/email
git commit -m "feat(template): compose an email renderer from a theme, overrides, a layout and extra types"
```

---

### Task 6: `./email/testing`, the conformance check

**Files:**

- Create: `packages/template/src/lib/email/testing/index.ts`
- Test: `packages/template/src/lib/email/testing/index.spec.ts`

**Interfaces:**

- Consumes: `EmailRenderer`, `EmailBlock`, `createEmailRenderer` (Task 5), `escapeHtml`, `variableTokens` (Task 1).
- Produces: `interface ConformanceFailure { readonly type: string; readonly problem: 'value-unescaped' | 'text-empty' | 'href-foreign' | 'render-threw'; readonly detail?: string }`, `checkEmailRenderer<Type extends string, Props>(renderer: EmailRenderer<Type, Props>, options: { readonly layoutProps: Props }): ConformanceFailure[]`.

- [ ] **Step 1: Write the failing spec**

`packages/template/src/lib/email/testing/index.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from '../fixtures.fixture.js';
import { createEmailRenderer } from '../renderer.js';
import { checkEmailRenderer } from './index.js';

describe('checkEmailRenderer', () => {
  it('passes the defaults', () => {
    expect(
      checkEmailRenderer(createEmailRenderer({ theme: FIXTURE_THEME }), { layoutProps: FIXTURE_LAYOUT_PROPS }),
    ).toEqual([]);
  });

  it('fails a block that prints a value raw', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: {
        paragraph: ({ content }, ctx) => ({
          html: `<tr><td>${ctx.text(content.text)}</td></tr>`,
          text: ctx.text(content.text),
        }),
      },
    });
    expect(checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS })).toContainEqual({
      type: 'paragraph',
      problem: 'value-unescaped',
    });
  });

  it('fails a block that holds text and drops the text arm', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: { callout: ({ content }, ctx) => ({ html: `<tr><td>${ctx.html(content.text)}</td></tr>`, text: '' }) },
    });
    expect(checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS })).toContainEqual({
      type: 'callout',
      problem: 'text-empty',
    });
  });

  it('fails a block that writes its own link', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: {
        button: ({ content }, ctx) => ({
          html: `<tr><td><a href="https://elsewhere.test">${ctx.html(content.label)}</a></td></tr>`,
          text: `${ctx.text(content.label)}\n`,
        }),
      },
    });
    expect(checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS })).toContainEqual(
      expect.objectContaining({ type: 'button', problem: 'href-foreign' }),
    );
  });

  it('fails a block whose render throws, and checks the rest', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: {
        code: () => {
          throw new Error('boom');
        },
      },
    });
    const failures = checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS });
    expect(failures).toEqual([{ type: 'code', problem: 'render-threw', detail: 'boom' }]);
  });

  it('fails a layout that prints the subject raw', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      layout: ({ body, subject }: { body: { html: string; text: string }; subject: string }) => ({
        html: `<h1>${subject}</h1>${body.html}`,
        text: body.text,
      }),
    });
    expect(checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS })).toContainEqual(
      expect.objectContaining({ problem: 'value-unescaped' }),
    );
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/testing`
Expected: FAIL, `Cannot find module './index.js'`.

- [ ] **Step 3: Write `testing/index.ts`**

```ts
import { escapeHtml } from '../../variables/interpolate.js';
import { variableTokens } from '../../variables/variable-tokens.js';
import type { EmailBlock } from '../block.js';
import type { EmailRenderer } from '../renderer.js';

/** One rule a renderer broke, on one block type. */
export interface ConformanceFailure {
  readonly type: string;
  readonly problem: 'value-unescaped' | 'text-empty' | 'href-foreign' | 'render-threw';
  readonly detail?: string;
}

/** A value that is markup if printed raw, and the url every link in a probe render must be. */
const PROBE = '<b data-probe="1">&"\'</b>';
const PROBE_URL = 'https://probe.invalid/path?a=1&b=2';

/** Every token a sample spells, its content and its lanes' content both. */
function sampleTokens(content: unknown, lanes: readonly (readonly EmailBlock[])[] | undefined): string[] {
  return [...variableTokens(content), ...(lanes ?? []).flat().flatMap((block) => variableTokens(block.content))];
}

/**
 * What a renderer gets wrong that a product cannot see in its own mail: a value printed raw, a block with no
 * text twin, a link not taken from a url variable, a render that throws. It renders every type the renderer
 * knows from that type's sample, each value a piece of markup, and answers each rule broken; `[]` conforms.
 * What a block looks like is not checked: that is the product's at level 2.
 */
export function checkEmailRenderer<Type extends string, Props>(
  renderer: EmailRenderer<Type, Props>,
  options: { readonly layoutProps: Props },
): ConformanceFailure[] {
  const failures: ConformanceFailure[] = [];
  for (const type of renderer.types) {
    const sample = renderer.sample(type);
    const variables: Record<string, string> = { probe_subject: PROBE };
    for (const name of sampleTokens(sample.content, sample.lanes)) {
      variables[name] = sample.variableTypes[name] === 'url' ? PROBE_URL : PROBE;
    }
    const block: EmailBlock = {
      id: `probe-${type}`,
      type,
      attributes: sample.attributes,
      content: sample.content,
      ...(sample.lanes === undefined ? {} : { lanes: sample.lanes }),
    };
    let rendered;
    try {
      rendered = renderer.render({
        blocks: [block],
        subject: 'Probe {{probe_subject}}',
        preheader: 'Probe {{probe_subject}}',
        locale: 'en',
        variables,
        variableTypes: { ...sample.variableTypes, probe_subject: 'string' },
        layoutProps: options.layoutProps,
      });
    } catch (error) {
      failures.push({ type, problem: 'render-threw', detail: error instanceof Error ? error.message : String(error) });
      continue;
    }
    if (rendered.html.includes(PROBE)) failures.push({ type, problem: 'value-unescaped' });
    if (renderer.holdsText(type) && !rendered.text.includes(PROBE) && !rendered.text.includes(PROBE_URL)) {
      failures.push({ type, problem: 'text-empty' });
    }
    for (const [, href] of rendered.html.matchAll(/href="([^"]*)"/g)) {
      if (href !== '' && href !== escapeHtml(PROBE_URL)) failures.push({ type, problem: 'href-foreign', detail: href });
    }
  }
  return failures;
}
```

- [ ] **Step 4: Run the spec**

Run: `npx nx test @zeroxsolutions/template -- src/lib/email/testing`
Expected: PASS. If "passes the defaults" fails, it names the default block that broke a rule. Fix that block, not the check.

- [ ] **Step 5: Commit**

```bash
git add packages/template/src/lib/email/testing
git commit -m "feat(template): check a composed email renderer against the rules a block cannot break"
```

---

### Task 7: The README, the root README row, and the built entries

**Files:**

- Modify: `packages/template/README.md`, `README.md` (the packages table), `CLAUDE.md` (the package count)

- [ ] **Step 1: Write the package README**

`packages/template/README.md` has these sections, each written from the code as built:

- `# @zeroxsolutions/template` and one paragraph: what it owns, and that template storage, keys, locales and delivery stay in the product.
- `## Install`: `pnpm add @zeroxsolutions/template zod`.
- `## Variables`: `interpolate`, the two arms and why only the html arm escapes, and `redactVariables` as an allow-list.
- `## SMS`: `renderSms` and its `missing`, and `measureSms` with the 160/70 units.
- `## Email`, with these parts:
  - The three levels, each with the code from the spec's "the renderer" section.
  - The `RenderContext` rules.
  - The problems a render reports.
  - That a product composes the renderer once and every caller imports it.
- `## Conformance`: `checkEmailRenderer` in a product's spec:

```ts
import { checkEmailRenderer } from '@zeroxsolutions/template/email/testing';
import { emailRenderer, layoutProps } from './email-renderer.js';

it('conforms', () => {
  expect(checkEmailRenderer(emailRenderer, { layoutProps })).toEqual([]);
});
```

- [ ] **Step 2: Add the package to the root README's table, and update CLAUDE.md's count**

Add this row to the root `README.md` table, after `queue`:

```md
| [`template`](./packages/template) | `.` `./sms` `./email` `./email/testing` | Message templates: the `{{name}}` grammar, interpolation and its html escape, redaction, display width (`.`); the SMS render and its segment measure (`./sms`); the email renderer a product themes, overrides per block and layout, and extends with block types (`./email`); the check a composed renderer runs against the rules a block cannot break (`./email/testing`). Owns no template storage, key or locale. |
```

In `CLAUDE.md`, the first paragraph says "Twelve published packages". Count `ls packages | wc -l` and write the number it prints.

- [ ] **Step 3: Build from a clean `dist` and import every entry**

```bash
rm -rf packages/template/dist
npx nx build @zeroxsolutions/template
node --input-type=module -e "
for (const entry of ['', '/sms', '/email', '/email/testing']) {
  const mod = await import('@zeroxsolutions/template' + entry);
  console.log(entry || '.', Object.keys(mod).sort().join(' '));
}"
```

Expected, one line per entry:

- `.` lists `VARIABLE_TOKEN VARIABLE_TYPES displayWidth escapeHtml interpolate redactVariables sameVariableTokens variableTokens`.
- `/sms` lists `SMS_SEGMENT_UNITS fitsOneSmsSegment measureSms renderSms`.
- `/email` lists `BlockTypeCollision EmailThemeInvalid assertEmailTheme createEmailRenderer defaultBlocks defaultLayout defineBlock sameBlockContent`.
- `/email/testing` lists `checkEmailRenderer`.

If the import fails to resolve the package name, run it from a scratch directory that depends on `file:packages/template` instead.

- [ ] **Step 4: Run the whole gate**

Run: `npx nx run-many -t lint typecheck build test`
Expected: every project passes.

```bash
grep -rnP '[^\x00-\x7F]' packages/template/src packages/template/README.md   # expect no output
grep -rni 'shell' packages/template/src packages/template/README.md          # expect no output
```

- [ ] **Step 5: Commit**

```bash
git add packages/template/README.md README.md CLAUDE.md
git commit -m "docs(template): describe the package and list it with the house libraries"
```

---

### Task 8: Release `0.1.0` (on the owner's word)

This publishes to npm, which cannot be taken back. Run it only once the owner says so, after the branch is merged to master.

- [ ] **Step 1: Read the release procedure and the versioning half of a dry run**

Follow CLAUDE.md's "Releasing" section and the repository's three release subcommands, with `--from` set to the last release tag so the changelog is not empty. Then:

```bash
git status --short                      # expect no output: nx release publishes the working tree's dist
rm -rf packages/template/dist && npx nx build @zeroxsolutions/template
npx nx release version 0.1.0 --projects=@zeroxsolutions/template --dry-run
```

Read the versioning half. Only `@zeroxsolutions/template` moves to `0.1.0`, because no package depends on it. If any other project is listed, stop and report it to the owner.

- [ ] **Step 2: Version, changelog, publish**

```bash
npx nx release version 0.1.0 --projects=@zeroxsolutions/template
npx nx release changelog 0.1.0 --projects=@zeroxsolutions/template --from=<the last release tag>
npx nx release publish --projects=@zeroxsolutions/template --access public
npm view @zeroxsolutions/template version   # expect 0.1.0
```

- [ ] **Step 3: Push the release commit and its tag by name**

```bash
git push origin master
git push origin @zeroxsolutions/template@0.1.0   # by name: --follow-tags re-pushes every annotated tag
```
