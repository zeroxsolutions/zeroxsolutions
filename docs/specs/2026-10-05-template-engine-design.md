# The template engine: `@zeroxsolutions/template`, with a theme, overridable blocks and a layout

Measured at zeroxsolutions `f27e388`, travel `e8e189d2` (`packages/notification`), and the design file
`travel.pen`: the `Mail` frame of `A - Email template` and the frame `spec/Email templates`, read on
2026-10-05. Answers travel#232.

## Why

travel's `packages/notification` holds an engine that is not a travel decision. One part renders a block
tree into an email's html and its plain-text twin. Another part fills `{{name}}` tokens and escapes them on
the html arm, and another decides which values a stored send keeps. Others measure a rendered line and an
SMS segment. A second product that sends templated mail or SMS can only get them by copying the files.

The renderer also does not draw the design. `render-blocks.ts` paints in Arial with a `#3355ff` button
that has a 4px radius, centred. The `Mail` frame instead uses the design system's tokens: Inter, a
`#007A55` button with a 10px radius on the left, and a left-aligned footer in `#63636D`. The colours were
written on 2026-09-09. The token reconciliation of 2026-09-21 covered the three apps only, so nothing
compared them.

A product on another design system needs more than other colours. It needs its own button, its own
callout and its own frame around the body. The same tree has to render in each, and the rules a product
must not break have to stay in one place: the escaping, the text twin and which variable may fill a link.

## What changes

A new package, `@zeroxsolutions/template`, first published as `0.1.0`. It has three entries, and none
of them imports a framework, a database, `@zeroxsolutions/cosmic` or anything of travel's.

| Entry             | Holds                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `.`               | the token grammar, interpolation and its html escape, redaction, display width                          |
| `./email`         | the block model, the email renderer and its three levels of customisation, the default theme and layout |
| `./email/testing` | the conformance check a product runs against the renderer it composed                                   |
| `./sms`           | the SMS render and its segment measure                                                                  |

`zod` is a peer at `^4.3.6`, as in `query`, `queue` and `server`, because a block definition's schemas are
the product's zod values too. `get-east-asian-width` is a dependency, at the `1.6.0` travel pins today.

`@zeroxsolutions/mail` and `@zeroxsolutions/sms` stay transports. Neither imports this package, and it
imports neither: a product composes a message here and hands it to them.

### `.`: what every channel shares

Moved from travel with their specs, unchanged in behaviour:

| Export                                                   | From travel                                                                                                 |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `VARIABLE_TOKEN`, `variableTokens`, `sameVariableTokens` | `lib/utils/variable-tokens.ts`                                                                              |
| `interpolate(template, variables, arm)` and `escapeHtml` | `lib/utils/interpolate-variables.ts`, renamed: the package has no other interpolation to tell it apart from |
| `redactVariables`                                        | `lib/utils/redact-variables.ts`                                                                             |
| `displayWidth`                                           | `lib/utils/display-width.ts`                                                                                |
| `VARIABLE_TYPES`, `VariableType`                         | `lib/constants/variable-type.ts`                                                                            |

What stays in travel: the variable bounds (`MAX_VARIABLES`, the name and value lengths), which are its
columns' sizes, and `VariableSet`, which is its aggregate's rule about declarations.

### `./email`: the block model

A block is plain data. The package does not use travel's `Block` entity: the id is a string the product
brands, and the tree is a value rather than an object graph.

```ts
interface EmailBlock<Type extends string = string> {
  readonly id: string;
  readonly type: Type;
  readonly attributes: Readonly<Record<string, unknown>>;
  /** This locale's text for the block; a divider's and a columns block's is `{}`. */
  readonly content: Readonly<Record<string, unknown>>;
  /** A columns block's lanes, each an ordered list; absent on every other type. */
  readonly lanes?: readonly (readonly EmailBlock<Type>[])[];
}
```

Each type is one definition, and the eight travel ships are the package's defaults:

```ts
interface BlockDefinition<Type extends string, Attributes, Content> {
  readonly type: Type;
  readonly attributes: ZodType<Attributes>; // strict: a key another type owns is refused
  readonly content: ZodType<Content>; // strict, for a write; render reads it leniently
  readonly holdsText: boolean;
  readonly holdsLanes: boolean; // true on `columns` alone, one level deep
  /** The sentences a machine translation replaces, and how the translated ones go back. */
  translate(content: Content, translateOne: (sentence: string) => Promise<string>): Promise<Content>;
  render(block: EmailBlock<Type>, ctx: RenderContext): RenderedBlock;
}
```

`paragraph`, `button`, `code`, `list`, `callout`, `divider`, `columns` and `html` keep their content
shapes and limits from `domain/block-content.ts`. Their attributes gain what the design's block
attributes table names, every one optional, so a stored `{}` still parses:

| Attribute    | Values                                     | On                                     |
| ------------ | ------------------------------------------ | -------------------------------------- |
| `align`      | `left` `center` `right`, default `left`    | paragraph, button, code, list, callout |
| `spaceAfter` | `small` `medium` `large`, default `medium` | every type                             |
| `width`      | `inline` `full`, default `inline`          | button                                 |
| `ratio`      | as today: 2 to 4 weights of at most 12     | columns                                |

The definition's `render` decides colour, font, size and spacing inside a block. The design's table puts
them out of a staff member's reach ("The shell owns them, and that is what keeps five templates looking
like one brand"), and a block definition is code a product owns, so they belong there.

### `./email`: the renderer, and three levels of customisation

```ts
const renderer = createEmailRenderer({
  theme, // level 1, required
  layout, // level 2, optional: the default layout otherwise
  blocks: { button, callout }, // level 2, optional: replaces the default for those types
  extraBlocks: [itinerary], // level 3, optional: types the defaults do not have
});

renderer.render({ blocks, subject, preheader, locale, variables, variableTypes, layoutProps });
// -> { subject, preheader, html, text, problems }
renderer.contentOf(type, content); // the strict write check: the parsed value, or null where refused
renderer.attributesOf(type, value);
renderer.translateContent(type, content, translateOne);
```

`variables` is the send's values, `Record<string, string | null>` as travel passes them today, and
`variableTypes` the template's declarations, `Record<string, VariableType>`. The render needs both: a
value says what to print, and only a declaration says which name may fill a link.

One composed renderer answers the render, the write checks and the translation. A product composes it
once, as a constant in its `lib/`, and every caller imports that constant: the sender, the preview, the
draft edit and the retranslation. A preview that called a second renderer could disagree with the mail
it previews, which is what the design's model exists to prevent ("The Preview panel calls the same
function the sender calls").

**Level 1, the theme.** Most products stop here.

```ts
interface EmailTheme {
  readonly colors: {
    readonly background: string;
    readonly foreground: string;
    readonly primary: string;
    readonly primaryForeground: string;
    readonly muted: string;
    readonly mutedForeground: string;
    readonly border: string;
  };
  readonly radius: number; // px
  readonly font: { readonly family: string; readonly fallback: string };
}
```

The names are shadcn's tokens, so a product on a shadcn style copies them across one for one. Every
colour is a `#rrggbb` or `#rrggbbaa` literal, checked when the renderer is composed. A mail client reads
no CSS variable and no `oklch()`, so the product resolves its tokens to hex. The package exports no
default theme, because a default would be a brand: a product that forgot to pass one would send mail in
somebody else's colours.

**Level 2, a block or the layout.** `blocks` replaces the default definition's `render` for the types it
names, and keeps that type's schemas and `translate`. So a stored tree renders through any product's
renderer, and a write checked by one is accepted by all. It is typed
`Partial<{ [T in DefaultBlockType]: BlockRenderer<T> }>`, so a misspelt type or a renderer reading the
wrong content shape does not compile.

```ts
type EmailLayout<Props> = (input: {
  readonly body: RenderedBlock; // the blocks, already rendered
  readonly subject: string;
  readonly preheader: string;
  readonly locale: string;
  readonly theme: EmailTheme;
  readonly props: Props; // the product's own: a logo, footer lines
}) => { readonly html: string; readonly text: string };
```

The layout is the frame around the body: the 600px table, the preheader, the header and the footer.
`layoutProps` is typed by the layout the renderer was composed with. The default layout's props are:

```ts
interface DefaultLayoutProps {
  readonly logo: { readonly url: string; readonly alt: string; readonly width: number };
  /** In the send's locale, top to bottom: legal name and address, support address, the notice. */
  readonly footer: readonly string[];
}
```

**Level 3, a new type.** `extraBlocks` takes whole definitions, `defineBlock({ type, attributes,
content, readAttributes, readContent, holdsText, holdsLanes, translate, render, sample })`. `attributes`
and `content` are the strict write schemas; `readAttributes` and `readContent` are the render's lenient
reads, which degrade what they cannot read to empty. `sample` is a block of the type that
`checkEmailRenderer` renders: attributes, content naming at least one variable where the type holds
text, those variables' types, and lanes for a type that holds them. A type that collides with a default or with
another extra is refused when the renderer is composed. The block-type union of the composed renderer
widens with them, so `contentOf('itinerary', ...)` type-checks on that renderer and on no other.

### `./email`: what a block renderer may not do

A renderer, default or a product's, never sees a raw value:

```ts
interface RenderContext {
  readonly theme: EmailTheme;
  readonly locale: string;
  html(template: string): string; // interpolated, the template's text and every value escaped
  markup(template: string): string; // interpolated, the template's markup as written, every value escaped
  text(template: string): string; // interpolated, nothing escaped
  href(template: string): RenderedBlock; // see below: escaped for the html arm, as is for the text arm
  lane(index: number): RenderedBlock; // a columns block's lane, rendered through the same renderer
}

interface RenderedBlock {
  readonly html: string;
  readonly text: string;
}
```

- **Escaping is the context's.** `ctx.html` is the way a block's text reaches the html arm, and it
  escapes the authored text as well as every value, so a product's block cannot print a traveller's
  display name unescaped, and a staff member's "Prices < 100" or an authored `<a href="{{name}}">` in a
  paragraph is text, not a tag. travel's renderer printed authored text as markup in every block; no
  stored template relied on it. The one exception is the `html` block, which renders through
  `ctx.markup`: its authored markup is printed as written and its variable values are still escaped;
  its text arm is the same text with the authored tags dropped before the values are filled. That
  block is why travel#140 isolates the preview in the staff app, and that stays in the staff app.
- **A link comes from a url variable.** `ctx.href` answers a template that is exactly one token, and only
  when the variable declared under that name is a `url` and its value starts `http:`, `https:` or
  `mailto:`; anything else renders as an empty href and a
  `problems` entry. The design's rule ("only ever the href of a button block. Never printed into a
  paragraph") is then the engine's, not every block author's. The scheme check is what keeps a
  `javascript:` value, which a webmail tab would run, out of a link. It answers both arms because the
  text arm prints the link too, and a block that took the html arm's value there would print `&amp;`.
- **Both arms are required.** `RenderedBlock` has no optional field, so a block without a text twin
  does not compile. The text arm is what a client with html off shows, and a mail without one is filed
  as spam by a large share of receivers, as `@zeroxsolutions/mail` states for the same reason.
- **A render never throws on content.** A malformed stored value degrades to empty, as
  `render-blocks.ts` does today with `.catch()` on every leaf. A variable the send did not fill, or an
  href that is not a url variable, is reported in `problems` (`{ blockId, kind, name }`), as
  `renderSms` reports `missing`. The sender decides what a problem means. travel's SMS delivery fails a
  send with a missing value today, while its email delivery sends the blank, and nothing reports it.
  Whether email starts failing on a problem is decided in travel's adoption plan.

### `./email`: the default layout and blocks draw the design

The defaults are the `Mail` frame of `travel.pen`, written against the theme rather than its literals:

| Part      | Default                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------- |
| frame     | `background` card, 1px `border`, `radius`, 16px padding, 10px gap, inside a 600px table             |
| logo      | top left, a hosted PNG at 2x with its alt text (`props.logo`)                                       |
| body text | 14px `font`, `foreground`                                                                           |
| button    | `primary` fill, `primaryForeground` 14px weight 500, `radius`, 32px high, 10px side padding, inline |
| code      | large and letter-spaced, as the design's `code` row says                                            |
| footer    | a `border` rule, then each of `props.footer` as a 12px `mutedForeground` line, left                 |

The footer's lines arrive in `layoutProps`, already in the send's locale. The account notice that
`render-blocks.ts` keeps per locale in `SHELL_COPY` moves to the product. Wording staff should be able to
edit (travel#163) is then the product's data, and the engine renders whatever lines it is handed.

### `./email/testing`: the conformance check

```ts
const failures = checkEmailRenderer(renderer, { layoutProps }); // [] when it conforms
```

It renders every type the renderer knows, the defaults, the replaced ones and the extras, from fixture
each definition's `sample`, every variable's value a piece of markup holding `<`, `&` and `"`, and every
`url` variable's value a fixed probe url. It reports:

- a value that reached the html arm unescaped
- an empty text arm on a block that holds text
- an href other than the probe url or an empty one, which is how an href a block
  wrote itself, or interpolated with `ctx.html`, shows up
- a render that threw

It checks what a block may not get wrong and leaves what a block looks like alone. A colour outside the
theme is a product's choice at level 2, which is the reason level 2 exists.

It returns failures rather than asserting, so it runs under any test runner; a product's spec asserts
the list is empty. The package's own specs run it on the defaults with a fixture theme.

### `./sms`

`renderSms`, `measureSms`, `fitsOneSmsSegment`, `SMS_SEGMENT_UNITS` and `SmsEncoding`, moved from travel's
`render-sms.ts`, `sms-segments.ts` and `constants/sms-segment.ts` with their specs. An SMS has no theme
and no layout. It shares only the token grammar with email, as travel#232 records it does today.

## What stays in travel

- Which templates exist, their keys, which locales are offered, and their content
  (`lib/constants/auth-templates.ts`).
- The template aggregate: drafts, versions, publication, translation states, `VariableSet`, and every
  refusal they raise. travel#138, #139 and #141 edit these, and they stay where they are.
- The theme, resolved from `apps/web-app/src/app/global.css`, with a spec that compares the two, so a
  token change that misses mail turns a test red.
- The logo, the legal lines and the footer copy (travel#116, #163).
- Isolating the preview in the staff app (travel#140).

travel#232 asked not to start while #10, #11 and #138 to #141 are open, because they edit the code that
moves. Measured against what moves, only the render and the content schemas do. #138, #139 and #141 edit
the aggregate and the error maps, #140 the staff app, and #10 and #11 the screens.

## Adoption in travel

This is a separate plan in travel, after `0.1.0` is published:

1. `lib/constants/email-renderer.ts` composes the renderer at level 1 with the theme, and
   `domain/block.ts` and `domain/block-content.ts` check through it.
2. The moved files and their specs leave `packages/notification`.
3. The delivery consumer and the preview render through the constant, and pass the logo and footer
   lines as `layoutProps`.
4. The seven auth templates are rewritten to the design's copy and written to each environment with
   `bootstrap --overwrite`, which adds a version and keeps the old one.

## Not in this change

- Inline marks in a paragraph (bold, link), which the design's block table allows and nothing renders
  today.
- A `duration` variable rendered in the locale's own units ("30 phut", "30 minutes"). The type exists,
  and its value is printed as given.
- Layout and block variants as items in the `ui-sdk` registry, which a product copies in and passes at
  level 2. They wait for a product that needs a look other than the defaults.
- The back office's block editor.

## Release

`0.1.0`, the package's first publish, scoped and public: the first publish of a scoped package needs
`--access public`. It is cut with the repository's three release subcommands, with `--from` set, or the
changelog comes out empty.

## Tests

- The specs that move keep their cases, renamed where the export was renamed.
- A spec per default block: its html and text from fixture content, under a fixture theme.
- A spec per level: a replaced `button` renders the product's markup with the default's schema; an extra
  type parses, translates and renders; a colliding extra is refused at composition; a theme colour that
  is not hex is refused at composition.
- `checkEmailRenderer` on the defaults answers `[]`. On a fixture renderer that prints a value raw, drops
  the text arm, or hard-codes an href, it answers one failure for each.
- `ctx.href` answers the value for a template that is one `url` token, and an empty href plus a
  `problems` entry for prose, two tokens, one token declared `string`, or a value whose scheme is not
  `http:`, `https:` or `mailto:`.
