import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineBlock, type EmailBlock, type RenderedBlock } from './block.js';
import { FIXTURE_LAYOUT_PROPS, FIXTURE_THEME } from './fixtures.fixture.js';
import type { DefaultLayoutProps } from './layout.js';
import { BlockTypeCollision, createEmailRenderer, sameBlockContent, type RenderEmailInput } from './renderer.js';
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

const paragraph = (id: string, text: string): EmailBlock => ({ id, type: 'paragraph', attributes: {}, content: { text } });

function input(
  blocks: readonly EmailBlock[],
  overrides: Partial<RenderEmailInput<DefaultLayoutProps>> = {},
): RenderEmailInput<DefaultLayoutProps> {
  return {
    blocks,
    subject: 'Verify your email',
    preheader: null,
    locale: 'en',
    variables: { name: 'Mai', verify_url: 'https://x.test/v' },
    variableTypes: { name: 'string', verify_url: 'url' },
    layoutProps: FIXTURE_LAYOUT_PROPS,
    ...overrides,
  };
}

describe('createEmailRenderer', () => {
  it('renders around stored blocks and lanes of a shape it cannot read, rather than throwing', () => {
    const renderer = createEmailRenderer({ theme: FIXTURE_THEME });
    const hostile = [
      null,
      paragraph('p1', 'kept'),
      { id: 'c1', type: 'columns', attributes: { ratio: [1, 1] }, content: {}, lanes: 'ab' },
      { id: 'c2', type: 'columns', attributes: { ratio: [1, 1] }, content: {}, lanes: [[null], 'x'] },
    ] as unknown as EmailBlock[];
    const rendered = renderer.render(input(hostile));
    expect(rendered.text).toContain('kept');
  });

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
      blocks: { button: ({ content }, ctx) => ({ html: `<tr><td data-own>${ctx.html(content.label)}</td></tr>`, text: 'own\n' }) },
    });
    const block: EmailBlock = { id: 'b1', type: 'button', attributes: {}, content: { label: 'Go', href: '{{verify_url}}' } };
    expect(renderer.render(input([block])).html).toContain('<td data-own>Go</td>');
    expect(renderer.contentOf('button', { label: 'Go' })).toBeNull();
  });

  it("level 2: frames the body in the layout it is given, with that layout's props", () => {
    const renderer = createEmailRenderer({
      theme: FIXTURE_THEME,
      layout: ({ body, props }: { body: RenderedBlock; props: { brand: string } }) => ({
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
    await expect(renderer.translateContent('itinerary', { stops: ['a'] }, async (s) => s.toUpperCase())).resolves.toEqual({
      stops: ['A'],
    });
    const rendered = renderer.render(input([{ id: 'i1', type: 'itinerary', attributes: {}, content: { stops: ['Hue', 'Hoi An'] } }]));
    expect(rendered.text).toContain('Hue -> Hoi An');
  });

  it('refuses an extra type that collides with a default or another extra', () => {
    const clash = defineBlock({ ...itinerary, type: 'paragraph' });
    expect(() => createEmailRenderer({ theme: FIXTURE_THEME, extraBlocks: [clash] })).toThrow(new BlockTypeCollision('paragraph'));
    expect(() => createEmailRenderer({ theme: FIXTURE_THEME, extraBlocks: [itinerary, itinerary] })).toThrow(BlockTypeCollision);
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
    const rendered = renderer.render(input([paragraph('p1', 'kept'), { id: 'x1', type: 'poll', attributes: {}, content: {} }]));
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
      input([], { subject: 'For {{name}} <3', preheader: 'Valid {{expiry}}', variables: { name: '<Mai>', expiry: '30 minutes' } }),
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
