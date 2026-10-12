# Template Layout Regions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@zeroxsolutions/template` renders header and footer blocks around the body through the one renderer, each region with its own values.

**Architecture:** `render()` takes an optional `regions` map. Each region renders its block list through the same block definitions and `RenderContext`, under its own `RenderState`, and reports problems tagged with its region. The layout receives both rendered regions. The default layout draws the header after the logo and the footer blocks above `props.footer`, and its output is unchanged when no region is given.

**Tech Stack:** TypeScript, zod 4, vitest via `@nx/vitest`, nx release.

**Spec:** `docs/specs/2026-10-07-template-layout-regions-design.md`

## Global Constraints

- Work in `/Users/tus/zeroxsolutions/zeroxsolutions/.claude/worktrees/feat+template-layout-regions`, branch `feat/template-layout-regions`. Run `pnpm install` there once before Task 1.
- Gate targets are `lint typecheck build test`. Run one project with `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/template`.
- Every authored character is plain ASCII.
- A render with no `regions` answers the same `html` and `text` as `0.1.2`, byte for byte.
- A region never reads the body's `variables`, and the body never reads a region's.
- The commit that changes `LayoutInput` and `RenderContext` is `feat(template)!` with a `BREAKING CHANGE:` body. The version is the one the release run prints.

## Review Focus

- A region and the body declare the same variable name with different values: each prints its own (Task 2).
- A region given as a non-array or with entries of another shape: it renders empty and does not throw, as the body does (Task 2).
- The same block id appears in the body and in a region and both miss a value: both problems are reported, not deduplicated into one (Task 2).
- A footer `columns` block whose lanes hold paragraphs: the lane paragraphs draw footer-sized text too (Task 3).
- A product's custom `EmailLayout` that ignores `regions`: it still compiles and renders the body (Task 2).

---

### Task 1: Pin today's output

**Files:**
- Create: `packages/template/src/lib/email/renderer.regionless.spec.ts`

**Interfaces:**
- Consumes: `createEmailRenderer`, `FIXTURE_THEME`, `FIXTURE_LAYOUT_PROPS` as they stand at `0.1.2`.
- Produces: an inline snapshot of `0.1.2`'s `html` and `text` that Tasks 2 and 3 must keep.

- [ ] **Step 1: Write the characterization spec**

```ts
import { describe, expect, it } from 'vitest';
import type { EmailBlock } from './block.js';
import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from './fixtures.fixture.js';
import { createEmailRenderer } from './renderer.js';

const blocks: EmailBlock[] = [
  { id: 'b1', type: 'paragraph', attributes: {}, content: { text: 'Hi {{name}},' } },
  { id: 'b2', type: 'paragraph', attributes: { tone: 'muted' }, content: { text: 'Ignore this if it was not you.' } },
  { id: 'b3', type: 'list', attributes: {}, content: { items: ['One', 'Two'] } },
  { id: 'b4', type: 'callout', attributes: {}, content: { text: 'Road closed.' } },
  { id: 'b5', type: 'button', attributes: {}, content: { label: 'Verify', href: '{{verify_url}}' } },
];

describe('a render with no regions', () => {
  it('answers what 0.1.2 answered', () => {
    const { html, text } = createEmailRenderer({ theme: FIXTURE_THEME }).render({
      blocks,
      subject: 'Verify your email',
      preheader: 'Works for 30 minutes',
      locale: 'en',
      variables: { name: 'Mai', verify_url: 'https://x.test/v' },
      variableTypes: { name: 'string', verify_url: 'url' },
      layoutProps: FIXTURE_LAYOUT_PROPS,
    });
    expect(html).toMatchInlineSnapshot();
    expect(text).toMatchInlineSnapshot();
  });
});
```

- [ ] **Step 2: Fill the snapshot from 0.1.2's code**

Run: `pnpm nx test @zeroxsolutions/template -- src/lib/email/renderer.regionless.spec.ts -u`
Expected: PASS, and vitest writes both strings into the two `toMatchInlineSnapshot()` calls.

- [ ] **Step 3: Run it again without `-u`**

Run: `pnpm nx test @zeroxsolutions/template -- src/lib/email/renderer.regionless.spec.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
MSG="$(mktemp)"
cat > "$MSG" <<'EOF'
test(template): pin the mail a render answers with no regions

Why: the regions change rewrites the layout and every text block's style, and a
render that passes no regions must keep answering 0.1.2's mail byte for byte.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/template/src/lib/email/renderer.regionless.spec.ts
git commit -F "$MSG" -- packages/template/src/lib/email/renderer.regionless.spec.ts
```

### Task 2: Render a header and a footer region

**Files:**
- Create: `packages/template/src/lib/email/region.ts`
- Modify: `packages/template/src/lib/email/block.ts` (`RenderProblem`, `RenderContext`)
- Modify: `packages/template/src/lib/email/context.ts` (`RenderState`, `createRenderContext`)
- Modify: `packages/template/src/lib/email/renderer.ts` (`RenderEmailInput`, `render`, `distinct`)
- Modify: `packages/template/src/lib/email/layout.ts` (`LayoutInput`, `defaultLayout`)
- Modify: `packages/template/src/lib/email/index.ts`
- Modify: `packages/template/src/lib/email/layout.spec.ts`, `packages/template/src/lib/email/renderer.spec.ts`
- Modify: `packages/template/src/lib/email/context.spec.ts`, `packages/template/src/lib/email/blocks/index.spec.ts` (each builds a `RenderState`)
- Modify: `packages/template/README.md` (the Level 2 section and the `RenderContext` table)

**Interfaces:**
- Produces:
  - `export const REGIONS = ['header', 'footer'] as const; export type Region = (typeof REGIONS)[number];`
  - `export interface RegionInput { readonly blocks: readonly EmailBlock[]; readonly variables: Variables; readonly variableTypes: Readonly<Record<string, VariableType>>; }`
  - `RenderEmailInput.regions?: Partial<Readonly<Record<Region, RegionInput>>>`
  - `RenderProblem.region?: Region`
  - `RenderContext.region: Region | 'body'`
  - `RenderState.region: Region | 'body'`
  - `LayoutInput.regions: Readonly<Record<Region, RenderedBlock>>`

- [ ] **Step 1: Write the failing renderer specs**

Append inside `describe('createEmailRenderer', ...)` in `renderer.spec.ts`:

```ts
  it('renders each region through the same blocks, with its own values', () => {
    const { html, text } = createEmailRenderer({ theme: FIXTURE_THEME }).render(
      input([paragraph('b1', 'Hi {{name}},')], {
        regions: {
          header: { blocks: [paragraph('h1', 'Header for {{name}}')], variables: { name: 'Header' }, variableTypes: { name: 'string' } },
          footer: { blocks: [paragraph('f1', 'Sent to {{recipient}}')], variables: { recipient: 'mai@x.test' }, variableTypes: { recipient: 'string' } },
        },
      }),
    );
    expect(html).toContain('Header for Header');
    expect(html).toContain('Hi Mai,');
    expect(html).toContain('Sent to mai@x.test');
    expect(html.indexOf('Header for Header')).toBeLessThan(html.indexOf('Hi Mai,'));
    expect(html.indexOf('Hi Mai,')).toBeLessThan(html.indexOf('Sent to mai@x.test'));
    expect(html.indexOf('Sent to mai@x.test')).toBeLessThan(html.indexOf('Example Company Limited'));
    expect(text).toBe(
      'Header for Header\n\nHi Mai,\n\nSent to mai@x.test\nExample Company Limited, 1 Example Street.\nSent because you created an account.',
    );
  });

  it('keeps the body and a region from reading each other\'s values', () => {
    const { problems } = createEmailRenderer({ theme: FIXTURE_THEME }).render(
      input([paragraph('b1', 'Hi {{recipient}}')], {
        regions: { footer: { blocks: [paragraph('f1', 'Hi {{name}}')], variables: { recipient: 'r' }, variableTypes: { recipient: 'string' } } },
      }),
    );
    expect(problems).toEqual([
      { blockId: 'b1', kind: 'variable-missing', name: 'recipient' },
      { blockId: 'f1', kind: 'variable-missing', name: 'name', region: 'footer' },
    ]);
  });

  it('reports one block id missing a value in the header and in the body as two problems, header first', () => {
    const { problems } = createEmailRenderer({ theme: FIXTURE_THEME }).render(
      input([paragraph('x', '{{gone}}')], {
        regions: { header: { blocks: [paragraph('x', '{{gone}}')], variables: {}, variableTypes: {} } },
      }),
    );
    expect(problems).toEqual([
      { blockId: 'x', kind: 'variable-missing', name: 'gone', region: 'header' },
      { blockId: 'x', kind: 'variable-missing', name: 'gone' },
    ]);
  });

  it('renders a region of a shape it cannot read as empty, rather than throwing', () => {
    const rendered = createEmailRenderer({ theme: FIXTURE_THEME }).render(
      input([paragraph('b1', 'Hi')], {
        regions: { footer: { blocks: 'nope' as unknown as EmailBlock[], variables: {}, variableTypes: {} } },
      }),
    );
    expect(rendered.problems).toEqual([]);
    expect(rendered.html).toContain('Hi');
  });

  it('hands a custom layout both regions, an absent one empty', () => {
    const seen: string[] = [];
    const renderer = createEmailRenderer<{ tag: string }>({
      theme: FIXTURE_THEME,
      layout: ({ body, regions }) => {
        seen.push(regions.header.html, regions.footer.html);
        return body;
      },
    });
    const { html } = renderer.render({
      ...input([paragraph('b1', 'Hi')]),
      layoutProps: { tag: 'x' },
      regions: { footer: { blocks: [paragraph('f1', 'Foot')], variables: {}, variableTypes: {} } },
    });
    expect(html).toContain('Hi');
    expect(seen[0]).toBe('');
    expect(seen[1]).toContain('Foot');
  });
```

- [ ] **Step 2: Write the failing layout specs**

In `layout.spec.ts`, change the helper so every call passes regions, and append:

```ts
const NO_REGIONS = {
  header: { html: '', text: '' },
  footer: { html: '', text: '' },
} as const satisfies LayoutInput<DefaultLayoutProps>['regions'];

function layout(overrides: Partial<LayoutInput<DefaultLayoutProps>> = {}): RenderedBlock {
  return defaultLayout({
    body: { html: '<tr><td>BODY</td></tr>', text: 'BODY\n\n' },
    regions: NO_REGIONS,
    subject: 'Verify your email',
    preheader: '',
    locale: 'en',
    theme: FIXTURE_THEME,
    props: FIXTURE_LAYOUT_PROPS,
    ...overrides,
  });
}
```

```ts
  it('draws the header after the logo and the footer blocks above the footer lines', () => {
    const { html, text } = layout({
      regions: {
        header: { html: '<tr><td>HEAD</td></tr>', text: 'HEAD\n\n' },
        footer: { html: '<tr><td>FOOT</td></tr>', text: 'FOOT\n\n' },
      },
    });
    expect(html.indexOf('logo@2x.png')).toBeLessThan(html.indexOf('HEAD'));
    expect(html.indexOf('HEAD')).toBeLessThan(html.indexOf('BODY'));
    expect(html.indexOf('BODY')).toBeLessThan(html.indexOf('FOOT'));
    expect(html.indexOf('FOOT')).toBeLessThan(html.indexOf('Example Company Limited'));
    expect(text).toBe(
      'HEAD\n\nBODY\n\nFOOT\nExample Company Limited, 1 Example Street.\nSent because you created an account.',
    );
  });
```

- [ ] **Step 3: Run them to verify they fail**

Run: `pnpm nx test @zeroxsolutions/template -- src/lib/email/renderer.spec.ts src/lib/email/layout.spec.ts`
Expected: FAIL. The runner strips types without checking them, so the failures are on `regions` being ignored: missing `Header for Header`, a missing `region: 'footer'` problem, one problem where two are expected, `regions` undefined in the custom layout, and the layout spec's order and text. `renders a region of a shape it cannot read as empty` passes already, because nothing reads `regions` yet; it turns red on a `renderRegion` that calls `given.blocks.filter` or `.map` without the array check.

- [ ] **Step 4: Declare the regions**

`packages/template/src/lib/email/region.ts`:

```ts
import type { VariableType } from '../variables/variable-type.js';
import type { Variables } from '../variables/variables.js';
import type { EmailBlock } from './block.js';

/** The two lists of blocks a layout frames around the body. */
export const REGIONS = ['header', 'footer'] as const;
export type Region = (typeof REGIONS)[number];

/**
 * One region's blocks and the values they print. A region never reads the body's values, so a send's
 * one-time code cannot reach a footer, and a region and a template may name the same variable.
 */
export interface RegionInput {
  readonly blocks: readonly EmailBlock[];
  readonly variables: Variables;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
}
```

In `block.ts`, add `import type { Region } from './region.js';` and change:

```ts
/** Something a render filled with empty rather than fail; `blockId` is null for the subject and preheader. */
export interface RenderProblem {
  readonly blockId: string | null;
  readonly kind: RenderProblemKind;
  readonly name?: string;
  /** The region the block sits in; absent for the body, the subject and the preheader. */
  readonly region?: Region;
}
```

and in `RenderContext`, after `readonly locale: string;`:

```ts
  /** Where the block renders, which decides the text size and colour a default block draws. */
  readonly region: Region | 'body';
```

- [ ] **Step 5: Carry the region through the context**

In `context.ts`, add `import type { Region } from './region.js';`, add to `RenderState`:

```ts
  /** The region every block rendered through this state sits in. */
  readonly region: Region | 'body';
```

replace `report` with:

```ts
  const report = (kind: RenderProblem['kind'], name?: string): void => {
    state.problems.push({
      blockId,
      kind,
      ...(name === undefined ? {} : { name }),
      ...(state.region === 'body' ? {} : { region: state.region }),
    });
  };
```

and add `region: state.region,` after `locale: state.locale,` in the returned context.

Two specs build a `RenderState` by hand and stop compiling once `region` is required (`typecheck` fails
TS2322 and TS2345; `test` stays green because the runner strips types). In `context.spec.ts`, change the
`state()` helper's literal to `{ theme: FIXTURE_THEME, locale: 'en', variables: {}, variableTypes: {}, problems: [], region: 'body', ...overrides }`.
In `blocks/index.spec.ts`, change the `render()` helper's first argument to
`{ theme: FIXTURE_THEME, locale: 'en', variables, variableTypes, problems, region: 'body' }`.

- [ ] **Step 6: Render the regions**

In `renderer.ts`, import `type Region, type RegionInput` from `./region.js`, add to `RenderEmailInput<Props>`:

```ts
  /** Blocks the layout frames around the body, each region with its own values; an absent region is empty. */
  readonly regions?: Partial<Readonly<Record<Region, RegionInput>>>;
```

change the `distinct` key to include the region:

```ts
    const key = `${problem.region ?? ''}\u0000${problem.blockId}\u0000${problem.kind}\u0000${problem.name ?? ''}`;
```

and replace the body of `render(input)` with:

```ts
    render(input): RenderedEmail {
      const problems: RenderProblem[] = [];
      // Stored JSON is read, not trusted: a list or lane of another shape renders as empty.
      const renderList = (state: RenderState, blocks: unknown, inLane: boolean): RenderedBlock => {
        const readable = Array.isArray(blocks) ? (blocks as unknown[]).filter(isBlock) : [];
        const parts = readable.map((block) => renderOne(state, block, inLane));
        return { html: parts.map((part) => part.html).join(''), text: parts.map((part) => part.text).join('') };
      };
      const renderOne = (state: RenderState, block: EmailBlock, inLane: boolean): RenderedBlock => {
        const definition = definitionOf(block.type);
        const where = state.region === 'body' ? {} : { region: state.region };
        if (definition === undefined) {
          problems.push({ blockId: block.id, kind: 'unknown-block-type', name: block.type, ...where });
          return EMPTY;
        }
        if (inLane && definition.holdsLanes) {
          problems.push({ blockId: block.id, kind: 'block-nested-too-deep', ...where });
          return EMPTY;
        }
        const lanes: readonly unknown[] = Array.isArray(block.lanes) ? block.lanes : [];
        const ctx = createRenderContext(state, block.id, (index) =>
          definition.holdsLanes ? renderList(state, lanes[index], true) : EMPTY,
        );
        return definition.render(
          { id: block.id, attributes: definition.readAttributes(block.attributes), content: definition.readContent(block.content) },
          ctx,
        );
      };

      const bodyState: RenderState = {
        theme,
        locale: input.locale,
        variables: input.variables,
        variableTypes: input.variableTypes,
        problems,
        region: 'body',
      };
      const renderRegion = (region: Region): RenderedBlock => {
        const given = input.regions?.[region];
        if (given === undefined) return EMPTY;
        return renderList(
          { theme, locale: input.locale, variables: given.variables, variableTypes: given.variableTypes, problems, region },
          given.blocks,
          false,
        );
      };

      const header = renderRegion('header');
      const body = renderList(bodyState, input.blocks, false);
      const footer = renderRegion('footer');
      const inbox = createRenderContext(bodyState, null, () => EMPTY);
      const subject = inbox.text(input.subject);
      const preheader = input.preheader === null ? '' : inbox.text(input.preheader);
      const { html, text } = layout({
        body,
        regions: { header, footer },
        subject,
        preheader,
        locale: input.locale,
        theme,
        props: input.layoutProps,
      });
      return { subject, preheader, html, text, problems: distinct(problems) };
    },
```

- [ ] **Step 7: Draw the regions in the default layout**

In `layout.ts`, import `type Region` from `./region.js`, add to `LayoutInput<Props>` after `body`:

```ts
  /** Each region already rendered; empty where the render was given none. */
  readonly regions: Readonly<Record<Region, RenderedBlock>>;
```

In `defaultLayout`, destructure `regions`, and:

- after the logo row `` `<tr><td style="padding:0 0 10px;">${logo}</td></tr>`, `` insert the line `regions.header.html,`;
- replace the footer row with:

```ts
    `<tr><td style="padding:10px 0 0;border-top:1px solid ${colors.border};">${
      regions.footer.html === '' ? '' : `<table ${TABLE} width="100%">${regions.footer.html}</table>`
    }${footer}</td></tr>`,
```

- replace the `text` line with:

```ts
  const header = regions.header.text.trim();
  const footerBlocks = regions.footer.text.trim();
  const text = [
    ...(header === '' ? [] : [header, '']),
    body.text.trim(),
    '',
    ...(footerBlocks === '' ? [] : [footerBlocks]),
    ...props.footer,
  ]
    .join('\n')
    .trim();
```

- [ ] **Step 8: Export the regions**

In `packages/template/src/lib/email/index.ts` add, between the `./layout.js` and `./renderer.js` exports:

```ts
export { REGIONS, type Region, type RegionInput } from './region.js';
```

- [ ] **Step 9: Run the specs**

Run: `pnpm nx test @zeroxsolutions/template`
Expected: PASS, `renderer.regionless.spec.ts` included.

- [ ] **Step 10: Document the regions in the README**

In `packages/template/README.md`'s "Level 2: a block's render, or the layout" section, after the paragraph ending "and the footer lines in the send's locale.", add:

```md
`render()` also takes `regions`: a `header` and a `footer`, each a list of blocks with its own
`variables` and `variableTypes`. A region renders through the same blocks and rules as the body and
never reads the body's values. A problem a region's block reports carries `region`. A layout receives
both regions rendered, in `regions`; the default layout draws the header after the logo and the footer
blocks above the footer lines. A layout that does not read `regions` draws no region blocks.
```

In the same section's example, change the layout's parameter to
`({ body, regions, subject, preheader, locale, theme, props })`.

In "What a block render may do", add a row after `ctx.lane(index)`:

```md
| `ctx.region` | `'header'`, `'footer'` or `'body'`: where the block renders |
```

- [ ] **Step 11: Gate and commit**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: all four succeed.

```bash
MSG="$(mktemp)"
cat > "$MSG" <<'EOF'
feat(template)!: render a header and a footer region around the body

Why: a product whose staff edit a mail's header and footer as blocks had to render
them through a second renderer, a preview that can disagree with the mail, or pass
them as one html block that is never translated. A region is a list of blocks with
its own values, rendered through the same blocks and rules as the body, so a send's
values never reach a footer. A problem a region's block reports names its region.

BREAKING CHANGE: `LayoutInput` gains a required `regions`, and `RenderContext` a
required `region`. Code that builds either one must add it. A custom `EmailLayout`
draws no region blocks until it reads `regions`. A render with no regions answers
the same mail as before.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
P=packages/template
git add "$P/src/lib/email/region.ts"
git commit -F "$MSG" -- "$P/README.md" "$P/src/lib/email/region.ts" "$P/src/lib/email/block.ts" \
  "$P/src/lib/email/context.ts" "$P/src/lib/email/renderer.ts" "$P/src/lib/email/layout.ts" \
  "$P/src/lib/email/index.ts" "$P/src/lib/email/layout.spec.ts" "$P/src/lib/email/renderer.spec.ts" \
  "$P/src/lib/email/context.spec.ts" "$P/src/lib/email/blocks/index.spec.ts"
git status --short
```

Expected: `git status --short` prints nothing under `packages/template`.

### Task 3: Draw footer text small and muted

**Files:**
- Modify: `packages/template/src/lib/email/blocks/shared.ts` (`textStyle`, new `textClassAttribute`)
- Modify: `packages/template/src/lib/email/blocks/paragraph.ts`, `list.ts`, `callout.ts`
- Modify: `packages/template/README.md` (the Level 2 paragraph Task 2 added)
- Test: `packages/template/src/lib/email/blocks/index.spec.ts`

**Interfaces:**
- Consumes: `RenderContext.region` (Task 2).
- Produces: `textStyle(theme: EmailTheme, region: Region | 'body', color?: string): string`; `textClassAttribute(region: Region | 'body'): string`.

- [ ] **Step 1: Write the failing specs**

In `blocks/index.spec.ts`, change the imports to
`import type { EmailBlock, RenderedBlock, RenderProblem } from '../block.js';` and
`import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from '../fixtures.fixture.js';`, add
`import { createEmailRenderer } from '../renderer.js';`, and append:

```ts
describe('text in the footer region', () => {
  const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
  const footerHtml = (block: EmailBlock): string =>
    renderer
      .render({
        blocks: [],
        subject: 's',
        preheader: null,
        locale: 'en',
        variables: {},
        variableTypes: {},
        layoutProps: { ...FIXTURE_LAYOUT_PROPS, footer: [] },
        regions: { footer: { blocks: [block], variables: {}, variableTypes: {} } },
      })
      .html;

  it.each([
    { id: 'p', type: 'paragraph', attributes: {}, content: { text: 'Foot' } },
    { id: 'l', type: 'list', attributes: {}, content: { items: ['Foot'] } },
    { id: 'c', type: 'callout', attributes: {}, content: { text: 'Foot' } },
  ])('draws a $type 12px over 17px in the muted foreground, with no phone resize', (block) => {
    const html = footerHtml(block);
    expect(html).toContain('font-size:12px;line-height:17px;color:#63636D;');
    expect(html).not.toContain('class="zx-text"');
  });

  it('draws a paragraph in a footer lane at the footer size', () => {
    const html = footerHtml({
      id: 'cols',
      type: 'columns',
      attributes: { ratio: [1, 1] },
      content: {},
      lanes: [[{ id: 'a', type: 'paragraph', attributes: {}, content: { text: 'Left' } }], []],
    });
    expect(html).toContain('font-size:12px;line-height:17px;color:#63636D;');
  });

  it('keeps a muted paragraph muted in the body, at the body size', () => {
    const html = renderer.render({
      blocks: [{ id: 'p', type: 'paragraph', attributes: { tone: 'muted' }, content: { text: 'Body' } }],
      subject: 's',
      preheader: null,
      locale: 'en',
      variables: {},
      variableTypes: {},
      layoutProps: FIXTURE_LAYOUT_PROPS,
    }).html;
    expect(html).toContain('font-size:14px;line-height:20px;color:#63636D;');
    expect(html).toContain('class="zx-text"');
  });
});
```

The class is asserted with its attribute because the default layout's `<style>` names `.zx-text` in
every mail, so a bare `'zx-text'` is in every render.

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm nx test @zeroxsolutions/template -- src/lib/email/blocks/index.spec.ts`
Expected: FAIL: the footer blocks draw `font-size:14px` and carry `class="zx-text"`. `keeps a muted paragraph muted in the body` passes already; it turns red on a `textStyle` that sizes or classes body text by anything but `region`.

- [ ] **Step 3: Size text by region**

In `blocks/shared.ts`, import `{ NARROW }` from `../narrow-screen.js` and `type { Region }` from `../region.js`, and replace `textStyle` with:

```ts
/**
 * Text in `region`: 12px over 17px and muted in the footer, as the default layout's footer lines are, and
 * 14px over 20px in the theme's foreground elsewhere. `color` overrides the region's default.
 */
export function textStyle(theme: EmailTheme, region: Region | 'body', color?: string): string {
  const footer = region === 'footer';
  const size = footer ? 'font-size:12px;line-height:17px;' : 'font-size:14px;line-height:20px;';
  const fill = color ?? (footer ? theme.colors.mutedForeground : theme.colors.foreground);
  return `font-family:${fontStack(theme)};${size}color:${fill};`;
}

/**
 * The class attribute, with its leading space, that a phone grows text by; empty in the footer, whose text
 * stays small on a phone as the footer lines do.
 */
export function textClassAttribute(region: Region | 'body'): string {
  return region === 'footer' ? '' : ` class="${NARROW.text}"`;
}
```

In `paragraph.ts`, replace the `const color = ...` line and the `html:` line with:

```ts
    const color = a.tone === 'muted' ? ctx.theme.colors.mutedForeground : undefined;
    return {
      html: row(a, `<div${textClassAttribute(ctx.region)} style="${textStyle(ctx.theme, ctx.region, color)}">${ctx.html(c.text)}</div>`),
```

In `list.ts`, replace `` `<ul class="${NARROW.text}" style="margin:0;padding-left:20px;${textStyle(ctx.theme)}">` `` with `` `<ul${textClassAttribute(ctx.region)} style="margin:0;padding-left:20px;${textStyle(ctx.theme, ctx.region)}">` ``.

In `callout.ts`, replace `${textStyle(ctx.theme)}` in `style` with `${textStyle(ctx.theme, ctx.region)}`, and `` `<td class="${NARROW.text}" style="${style}">` `` with `` `<td${textClassAttribute(ctx.region)} style="${style}">` ``.

In all three, add `textClassAttribute` to the `./shared.js` import and delete
`import { NARROW } from '../narrow-screen.js';`, which nothing else in those files uses; `lint` fails
on the unused import otherwise.

In the README paragraph Task 2 added, append: "A default text block in the footer draws 12px in the
muted foreground, as the footer lines do, and does not grow on a phone; an override reads
`ctx.region` to do the same."

- [ ] **Step 4: Run the package's specs**

Run: `pnpm nx test @zeroxsolutions/template`
Expected: PASS, `renderer.regionless.spec.ts` included: the body draws as before.

- [ ] **Step 5: Gate and commit**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: all four succeed.

```bash
MSG="$(mktemp)"
cat > "$MSG" <<'EOF'
feat(template): draw footer text small and muted, as the footer lines are

Why: a paragraph in the footer region drew at body size and grew to 16px on a
phone, louder than the footer lines printed under it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
P=packages/template/src/lib/email/blocks
git commit -F "$MSG" -- packages/template/README.md "$P/shared.ts" "$P/paragraph.ts" "$P/list.ts" "$P/callout.ts" "$P/index.spec.ts"
```

### Task 4: Check an override in every region

**Files:**
- Modify: `packages/template/src/lib/email/testing/index.ts`
- Test: `packages/template/src/lib/email/testing/index.spec.ts`

**Interfaces:**
- Consumes: `REGIONS`, `Region` (Task 2).
- Produces: `ConformanceFailure.region?: Region`, set when the rule broke in that region rather than the body.

- [ ] **Step 1: Write the failing spec**

Append to `testing/index.spec.ts`:

```ts
  it('names the region an override breaks a rule in', () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      blocks: {
        paragraph: ({ content }, ctx) =>
          ctx.region === 'footer'
            ? { html: `<tr><td>${ctx.text(content.text)}</td></tr>`, text: ctx.text(content.text) }
            : { html: `<tr><td>${ctx.html(content.text)}</td></tr>`, text: ctx.text(content.text) },
      },
    });
    const failures = checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS });
    expect(failures).toContainEqual({ type: 'paragraph', problem: 'value-unescaped', region: 'footer' });
    expect(failures).not.toContainEqual({ type: 'paragraph', problem: 'value-unescaped' });
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm nx test @zeroxsolutions/template -- src/lib/email/testing/index.spec.ts`
Expected: FAIL: no failure carries `region`, because the probe renders only in the body.

- [ ] **Step 3: Probe each block in the body and in each region**

In `testing/index.ts`, import `{ REGIONS, type Region }` from `../region.js`, add `readonly region?: Region;` to `ConformanceFailure`, and replace the loop body after `const block: EmailBlock = {...};` with a loop over places:

```ts
    for (const place of ['body', ...REGIONS] as const) {
      const where = place === 'body' ? {} : { region: place };
      const probeVariableTypes = { ...sample.variableTypes, probe_subject: 'string' as const };
      let rendered: RenderedEmail;
      try {
        rendered = renderer.render({
          blocks: place === 'body' ? [block] : [],
          // The subject and preheader are the layout's to escape, so only the body place probes them; a
          // region place probing them too would blame a region for the layout's fault.
          subject: place === 'body' ? 'Probe {{probe_subject}}' : 'Probe',
          preheader: place === 'body' ? 'Probe {{probe_subject}}' : 'Probe',
          locale: 'en',
          variables,
          variableTypes: probeVariableTypes,
          layoutProps: options.layoutProps,
          ...(place === 'body' ? {} : { regions: { [place]: { blocks: [block], variables, variableTypes: probeVariableTypes } } }),
        });
      } catch (error) {
        failures.push({ type, problem: 'render-threw', detail: error instanceof Error ? error.message : String(error), ...where });
        continue;
      }
      if (rendered.html.includes(PROBE)) failures.push({ type, problem: 'value-unescaped', ...where });
      if (renderer.holdsText(type) && !rendered.text.includes(PROBE) && !rendered.text.includes(PROBE_URL)) {
        failures.push({ type, problem: 'text-empty', ...where });
      }
      for (const [, href] of rendered.html.matchAll(/href="([^"]*)"/g)) {
        if (href !== '' && href !== escapeHtml(PROBE_URL)) failures.push({ type, problem: 'href-foreign', detail: href, ...where });
      }
    }
```

A render that throws now throws once per place, so in `testing/index.spec.ts` change the expected list of
`'fails a block whose render throws, and checks the rest'` to:

```ts
    expect(checkEmailRenderer(renderer, { layoutProps: FIXTURE_LAYOUT_PROPS })).toEqual([
      { type: 'code', problem: 'render-threw', detail: 'boom' },
      { type: 'code', problem: 'render-threw', detail: 'boom', region: 'header' },
      { type: 'code', problem: 'render-threw', detail: 'boom', region: 'footer' },
    ]);
```

In the docblock of `checkEmailRenderer`, replace "It renders every type the renderer knows from that
type's sample" with "It renders every type the renderer knows from that type's sample, once in the body
and once in each region,". Add `/** The region the rule broke in; absent where it broke in the body. */`
above `ConformanceFailure.region`.

In the README's "Conformance" section, after "a render that threw.", add: "Each sample renders once in
the body and once in each region, and a rule broken in a region carries `region`."

- [ ] **Step 4: Run the package's specs**

Run: `pnpm nx test @zeroxsolutions/template`
Expected: PASS.

- [ ] **Step 5: Gate and commit**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/template`
Expected: all four succeed.

```bash
MSG="$(mktemp)"
cat > "$MSG" <<'EOF'
feat(template): check a renderer's blocks in every region

Why: the check rendered each sample in the body alone, so a block override that
prints a value raw only in the footer passed it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
P=packages/template/src/lib/email/testing
git commit -F "$MSG" -- packages/template/README.md "$P/index.ts" "$P/index.spec.ts"
```

### Task 5: Pull request and release

**Files:** none beyond the release commit the tool writes.

- [ ] **Step 1: Push and open the pull request**

Ask the coordinator for the gate first (`XIN GATE feat/template-layout-regions: push`), then:

```bash
git push -u origin feat/template-layout-regions
gh pr create --title "feat(template)!: render a header and a footer region around the body" --body "$(cat <<'EOF'
Adds `regions` to `render()`: a header and a footer, each a list of blocks with its own values, rendered through the same blocks and rules as the body. The default layout draws them around the body; footer text draws 12px and muted. A render with no regions answers the same mail as 0.1.2 (pinned in `renderer.regionless.spec.ts`).

Breaking: `LayoutInput.regions` and `RenderContext.region` are required members.

For zeroxsolutions/travel#163. Spec: `docs/specs/2026-10-07-template-layout-regions-design.md`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 2: Merge once CI is green**

```bash
gh pr checks --watch
gh pr merge --merge
```

- [ ] **Step 3: Release from a clean master**

In this worktree, at the merge commit, with no stale incremental compiler state:

```bash
SCRATCH="$(mktemp -d)"
git fetch origin
git switch --detach origin/master
git status --short
find . -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
pnpm nx release --projects=@zeroxsolutions/template --dry-run 2>&1 | tee "$SCRATCH/release-dry.log"
```

Expected: `git status --short` prints nothing. The versioning half of the dry run bumps
`@zeroxsolutions/template` alone, as a breaking change; no package depends on it, so nothing fans out.
Any other project bumping stops the task until its cause is read (`CLAUDE.md`, "Two things widen a
release").

```bash
pnpm nx release --projects=@zeroxsolutions/template --yes 2>&1 | tee "$SCRATCH/release.log"
```

Expected: one version written, one changelog entry, a `chore(release): publish` commit, one tag, one
publish. The `preVersionCommand` clears every `dist/` and rebuilds with no cache. In the tarball listing,
the file count matches `packages/template/dist` and there is a `dist/lib/email/region.js`. Read the
version off the log; 0.x shifts a breaking bump down a place, so it is not predicted here. That version
is `<REGIONS_RELEASE>` in the travel plan.

```bash
git push origin HEAD:master
git push origin '@zeroxsolutions/template@<the version the run printed>'
```
