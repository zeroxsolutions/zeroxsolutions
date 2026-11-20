# @zeroxsolutions/template

Message templates: the `{{name}}` grammar every channel shares, the SMS render and what it costs, and
an email renderer a product themes, overrides per block and layout, and extends with block types.

What it does not own is where a template lives. Template storage, keys, locales, versions and delivery
stay in the product, which hands this package a body and a send's values and gets back what to send.

## Install

```sh
pnpm add @zeroxsolutions/template zod
```

`zod` is a peer: a product's own block definitions write their schemas with it, and two copies would
make a product's schema and this package's disagree about what a schema is.

## Variables

```ts
import { interpolate, redactVariables } from '@zeroxsolutions/template';

interpolate('Hi {{name}}', { name: '<Mai>' }, 'html'); // 'Hi &lt;Mai&gt;'
interpolate('Hi {{name}}', { name: '<Mai>' }, 'text'); // 'Hi <Mai>'
```

A value reaches a template from a person, a display name a traveller typed, so the html arm escapes
every value and the text arm prints it as it is. A name the send did not fill, or filled with `null`,
fills as empty.

`redactVariables(variables, nonSensitive)` is an allow-list: a name not in `nonSensitive` keeps its key
and loses its value, so a stored send still shows what it was given without holding a code or a link.

## Inline markup

A paragraph's or a callout's `text` and each item of a list may carry three marks, and no block's other
text does: a button's label, a code block and an html block stay plain.

| Written          | Drawn                        |
| ---------------- | ---------------------------- |
| `**bold**`       | bold                         |
| `_italic_`       | italic                       |
| `[label]({{u}})` | a link, `u` a declared `url` |

Each `**` or `_` turns its mark on or off where it stands, so a mark may wrap another, and a mark around a
link reaches its label. A `\` before `*`, `_`, `[`, `]` or `\` draws that character as it is; any other
`\` is text. A mark left open, a link whose target is not exactly one `{{name}}`, an empty label and a
link inside a link are refused on write. The field stays a string, and `BLOCK_TEXT_MAX_LENGTH` counts it
with its markers.

A link's target passes the check a button's does: one `url` variable whose value is `http`, `https` or
`mailto`. A refused link draws its label as plain text and reports the same problem a button does. The
text arm drops the markers and prints a link as `label (url)`, or as the label alone when refused.

```ts
// text: 'Your **{{place}}** trip starts _soon_. [Open the plan]({{plan_url}})'
// text arm: 'Your Hoi An trip starts soon. Open the plan (https://x.test/plan)'
```

A value is filled as text inside the marks, so a value holding `**` draws as those characters. The
renderer fills only a `{{name}}` the text spells whole at that place. A text whose markers, once dropped,
or escapes, once resolved, would join the characters around them into a name it never spelled there
(`{{a****b}}`, `{{a\_b}}`, `**[{**{a}**}]({{u}})**`) is refused. So is a text whose runs would not print
back to the same runs, such as `_{{a**_**b}}`, which prints `_{{a_b}}`. A stored text that is refused draws
with its markers shown as written and its real `{{name}}` tokens filled.

```ts
import { parseInlineMarkup, plainInlineText, printInlineMarkup, sameInlineMarkup } from '@zeroxsolutions/template';
```

`parseInlineMarkup` reads a text into runs or names the problem and its offset, `printInlineMarkup`
prints runs a parse produced back to a source, `plainInlineText` is what a reader sees, and
`sameInlineMarkup` checks that a translation, or a list of them item by item, carries the source's
spans and links. A custom block draws its marked text through `ctx.inline(template)`, which returns
`{ html, text }`.

## SMS

```ts
import { renderSms } from '@zeroxsolutions/template/sms';

const { text, measure, fitsOneSegment, missing } = renderSms(body, variables);
```

`missing` lists every token the body names that the send did not fill. The render fills those as
empty, so a sender that ignores `missing` sends a billed message with a blank in it.

`measureSms` counts GSM-7 units (160 a segment) while every character is ASCII, and UTF-16 units (70
a segment) once one is not.

## Email

A product composes one renderer, as a constant, and every caller imports it: the sender, the preview,
the draft edit and the retranslation. A preview drawn by a second renderer can disagree with the mail
it previews.

```ts
import { createEmailRenderer } from '@zeroxsolutions/template/email';

export const emailRenderer = createEmailRenderer({ theme });

const { subject, preheader, html, text, problems } = emailRenderer.render({
  blocks,
  subject,
  preheader,
  locale,
  variables,
  variableTypes,
  layoutProps,
});
```

`variableTypes` is the template's declarations. Only a name declared `url` may fill a link.

### Level 1: the theme

```ts
const theme: EmailTheme = {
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

The names are shadcn's tokens. Every colour is a `#rrggbb` or `#rrggbbaa` literal: no mail client
resolves a CSS variable or an `oklch()`, so a product resolves its tokens to hex first. A colour that
is not hex, a negative radius, or a font name holding `"` or `;` throws `EmailThemeInvalid` when the
renderer is composed. There is no default theme, because a default would send a product's mail in
somebody else's colours.

### Level 2: a block's render, or the layout

```ts
const emailRenderer = createEmailRenderer({
  theme,
  blocks: {
    button: ({ attributes, content }, ctx) => {
      const href = ctx.href(content.href);
      return {
        html: `<tr><td><a href="${href.html}">${ctx.html(content.label)}</a></td></tr>`,
        text: `${ctx.text(content.label)}: ${href.text}\n\n`,
      };
    },
  },
  layout: ({ body, regions, subject, preheader, locale, theme, props }) => ({ html: '...', text: '...' }),
});
```

`blocks` replaces the render of the default types it names and keeps their schemas and translation, so
a block written through one product's renderer is accepted by every other. `layout` replaces the frame
around the body, and `layoutProps` is typed by it. Without one, the default layout takes
`DefaultLayoutProps`: a hosted PNG logo at 2x with its alt text, and the footer lines in the send's
locale.

`render()` also takes `regions`: a `header` and a `footer`, each a list of blocks with its own
`variables` and `variableTypes`. A region renders through the same blocks and rules as the body and
never reads the body's values. A problem a region's block reports carries `region`. A layout receives
both regions rendered, in `regions`; the default layout draws the header after the logo and the footer
blocks above the footer lines. A layout that does not read `regions` draws no region blocks. A default
text block in the footer draws 12px in the muted foreground, as the footer lines do, and does not grow
on a phone; an override reads `ctx.region` to do the same.

### Level 3: a new block type

```ts
const itinerary = defineBlock({
  type: 'itinerary',
  attributes: z.object({}).strict(),
  content: z.object({ stops: z.array(z.string().min(1)).min(1) }).strict(),
  readAttributes: () => ({}),
  readContent: (raw) => /* lenient: what it cannot read degrades to empty */,
  holdsText: true,
  holdsLanes: false,
  async translate(source, translateOne) { /* replace each sentence */ },
  render({ content }, ctx) { /* both arms, through ctx */ },
  sample: { attributes: {}, content: { stops: ['{{from}}', 'Hoi An'] }, variableTypes: { from: 'string' } },
});

const emailRenderer = createEmailRenderer({ theme, extraBlocks: [itinerary] });
emailRenderer.contentOf('itinerary', value); // the strict write check: the parsed value, or null
```

A type that collides with a default or with another extra throws `BlockTypeCollision` when the
renderer is composed.

### What a block render may do

A render reaches a value only through its `RenderContext`:

| Call                   | Answers                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.html(template)`   | the template's text and every value, escaped: authored text is text, never a tag                                                            |
| `ctx.markup(template)` | the template's own markup as written, every value escaped; the `html` block's arm and no other's                                            |
| `ctx.text(template)`   | the template with every value printed as it is                                                                                              |
| `ctx.inline(template)` | `{ html, text }` for a template carrying inline markup: marks and links drawn, values escaped on `html` as `ctx.html` does                  |
| `ctx.href(template)`   | `{ html, text }` for a template that is exactly one token declared `url` whose value starts `http:`, `https:` or `mailto:`; empty otherwise |
| `ctx.lane(index)`      | a lane-holding block's lane, rendered through the same renderer                                                                             |
| `ctx.region`           | `'header'`, `'footer'` or `'body'`: where the block renders                                                                                 |

`RenderedBlock` has no optional field, so a block without a plain-text twin does not compile. A mail
with no text alternative is filed as spam by a large share of receivers.

### Problems

A render never throws on stored content: malformed content degrades to empty, and what it filled with
empty is reported in `problems`, once each.

| `kind`                  | Reported when                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `variable-missing`      | a token the send did not fill                                                           |
| `href-not-url-variable` | a link template that is not exactly one `url` token                                     |
| `href-scheme-refused`   | a `url` value whose scheme is not `http:`, `https:` or `mailto:`, such as `javascript:` |
| `unknown-block-type`    | a stored block of a type this renderer does not know; the rest of the mail renders      |
| `block-nested-too-deep` | a lane-holding block stored inside a lane                                               |

What a problem means is the sender's decision: a sender can refuse the send, or send the blank and log.

## Conformance

`checkEmailRenderer` renders every type a renderer knows from that type's `sample`, each value a piece
of markup, and answers each rule a block or the layout broke: a value printed raw, an empty text arm on
a block that holds text, a link not taken from a `url` variable, a render that threw. Each sample renders
once in the body and once in each region, and a rule broken in a region carries `region`. A custom layout
that does not draw `regions` therefore fails `text-empty` once per region, header and footer, for every
block that holds text: the region's text never reaches the output. It does not check what a block looks
like, which is the product's choice at level 2.

```ts
import { checkEmailRenderer } from '@zeroxsolutions/template/email/testing';
import { emailRenderer, layoutProps } from './email-renderer.js';

it('conforms', () => {
  expect(checkEmailRenderer(emailRenderer, { layoutProps })).toEqual([]);
});
```
