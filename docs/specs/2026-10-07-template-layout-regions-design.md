# Blocks in the header and the footer of a mail

Measured at zeroxsolutions `08f3366`, `@zeroxsolutions/template` `0.1.2`. For travel#163, whose
staff edit the header and the footer of every mail as blocks, the way they edit a template's body.

## Problem

`render()` takes one list of blocks, the body. The layout frames it with `props`, and the default
layout's `props` hold a logo and `footer: readonly string[]`. A product that wants blocks above or
below the body has two ways today, and the package's own rules refuse both:

- render the header and footer blocks through a second renderer and pass the HTML in `props`. A second
  renderer is a preview that can disagree with the mail it previews, which is why the package's README
  says a product composes one renderer;
- pass the HTML as one `html` block. That one block is never translated and is the one block that can
  break the layout.

## What changes

`RenderEmailInput` gains `regions`. Each region is a list of blocks with its own values:

```ts
export const REGIONS = ['header', 'footer'] as const;
export type Region = (typeof REGIONS)[number];

export interface RegionInput {
  readonly blocks: readonly EmailBlock[];
  readonly variables: Variables;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
}

export interface RenderEmailInput<Props> {
  // ...unchanged
  readonly regions?: Partial<Record<Region, RegionInput>>;
}
```

- **Each region reads its own values.** A region never sees the body's `variables`, so a send's values,
  which may be a one-time code, cannot be printed in a footer. The body never sees a region's values
  either. Because the values are kept apart, a region and a template can use the same variable name
  without either one shadowing the other.
- A region renders through the same block definitions, the same `RenderContext` and the same rules as
  the body: escaping, links only through a `url` variable, one level of lanes. A region that is absent
  renders as empty.
- **`RenderProblem` gains `region?: Region`**, set on every problem a region's block reports. On a body
  problem it is absent, so 0.1.x callers that compare problems read the same values.
- **`RenderContext` gains `region: Region | 'body'`.** `textStyle(theme, region, color)` uses 12px
  over 17px in `footer` and 14px over 20px elsewhere, and its default colour is `mutedForeground` in
  `footer` and `foreground` elsewhere. A block that names `tone: 'muted'` draws `mutedForeground` in
  every region, as it does today. A text block in the footer drops the `zx-text` class, so a phone keeps
  footer text small as it keeps today's footer lines. Size and colour stay outside a block's attributes,
  so staff still pick neither.
- **`LayoutInput` gains `regions: Record<Region, RenderedBlock>`**, with both regions present and empty
  where none was given.
- **`defaultLayout` draws:** the logo, then the header region, then the body, then the rule, then the
  footer region, then each line of `props.footer`. A product that passes no regions renders
  byte-for-byte as it does under 0.1.2.

`checkEmailRenderer` renders each block's sample once in each region and reports which region broke a
rule, so a product's block override has to hold up in the footer as well as in the body.

## Release

A breaking change, committed as `feat(template)!` with a `BREAKING CHANGE:` body, because two exported
types gain a required member: a consumer that builds a `LayoutInput` or a `RenderContext` itself stops
compiling. A caller that only calls `render()` compiles and renders the same mail. A custom
`EmailLayout` compiles but draws no region blocks until it reads `regions`, and the commit body says
so, since the changelog is generated from it. The version is the one the release run prints.

## Tests

Unit, in the package:

- with no `regions`, `render()` answers the same `html` and `text` as `0.1.2` for the fixture mail,
  pinned as a string taken from `0.1.2`;
- a region's block cannot print a body variable, and a body block cannot print a region's;
- every problem a region's block reports carries its `region`, and a body problem carries none;
- in the footer, a paragraph draws 12px over 17px in `mutedForeground`, and `tone: 'muted'` draws the
  same colour in every region;
- `checkEmailRenderer` names the region a broken override fails in.

## Out of scope

- An image block. The logo stays a prop.
- Which block types a product allows in a region. The package renders every type it knows in every
  region; a product that allows fewer refuses the rest on its write.
