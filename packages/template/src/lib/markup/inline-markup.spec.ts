import { describe, expect, it } from 'vitest';
import {
  type InlineRun,
  parseInlineMarkup,
  plainInlineText,
  printInlineMarkup,
  sameInlineMarkup,
} from './inline-markup.js';

const plain = (text: string): InlineRun => ({ kind: 'text', text, bold: false, italic: false });

function runsOf(source: string): readonly InlineRun[] {
  const parsed = parseInlineMarkup(source);
  if (!parsed.ok) throw new Error(`refused ${source}: ${parsed.problem}`);
  return parsed.runs;
}

describe('parseInlineMarkup', () => {
  it('parses plain text as one run', () => {
    expect(runsOf('Hi {{name}},')).toEqual([plain('Hi {{name}},')]);
  });

  it('parses bold, italic and both', () => {
    expect(runsOf('a **b** _c_ **_d_**')).toEqual([
      plain('a '),
      { kind: 'text', text: 'b', bold: true, italic: false },
      plain(' '),
      { kind: 'text', text: 'c', bold: false, italic: true },
      plain(' '),
      { kind: 'text', text: 'd', bold: true, italic: true },
    ]);
  });

  it('parses a link with a marked label', () => {
    expect(runsOf('[Open **now**]({{trip_url}})')).toEqual([
      {
        kind: 'link',
        variable: 'trip_url',
        label: [plain('Open '), { kind: 'text', text: 'now', bold: true, italic: false }],
      },
    ]);
  });

  it('parses a variable token with an underscore as text', () => {
    expect(runsOf('{{first_name}}')).toEqual([plain('{{first_name}}')]);
  });

  it('resolves escapes', () => {
    expect(runsOf('\\*\\*x\\_ \\[y\\] \\\\')).toEqual([plain('**x_ [y] \\')]);
    expect(runsOf('\\n')).toEqual([plain('\\n')]);
  });

  it('keeps a lone star as text', () => {
    expect(runsOf('5 * 3')).toEqual([plain('5 * 3')]);
  });

  it.each([
    ['**a', 'marker-unclosed', 0],
    ['_a', 'marker-unclosed', 0],
    ['[a', 'link-unclosed', 0],
    ['[a](https://x)', 'link-target-not-one-token', 3],
    ['[a]({{u}} {{v}})', 'link-target-not-one-token', 3],
    ['[]({{u}})', 'link-label-empty', 0],
    ['[[a]({{u}})]({{v}})', 'link-nested', 1],
  ])('refuses %j as %s at %i', (source, problem, offset) => {
    expect(parseInlineMarkup(source)).toEqual({ ok: false, problem, offset });
  });
});

describe('printInlineMarkup', () => {
  it.each([
    'Hi {{name}},',
    'a **b** _c_ **_d_**',
    '[Open **now**]({{trip_url}})',
    '{{first_name}}',
    '\\*\\*x\\_ \\[y\\] \\\\',
    '\\n',
    '5 * 3',
    '**[a **b**]({{u}})**',
    '_[a _b_]({{u}})_',
  ])('prints what it parsed from %j', (source) => {
    expect(runsOf(printInlineMarkup(runsOf(source)))).toEqual(runsOf(source));
  });

  it("merges the marks folded into a label with the label's own", () => {
    expect(runsOf('**[a **b**]({{u}})**')).toEqual([
      { kind: 'link', variable: 'u', label: [{ kind: 'text', text: 'a b', bold: true, italic: false }] },
    ]);
  });

  it.each(['a **b** _c_', '[Open **now**]({{trip_url}})'])('prints the canonical %j as it came', (source) => {
    expect(printInlineMarkup(runsOf(source))).toBe(source);
  });

  it('escapes markers in text when printing', () => {
    expect(printInlineMarkup([plain('a*b_[c]\\')])).toBe('a\\*b\\_\\[c\\]\\\\');
  });
});

describe('plainInlineText', () => {
  it('drops markers, resolves escapes and reads a link as its label', () => {
    expect(plainInlineText('**Hi** [there]({{u}}) \\_')).toBe('Hi there _');
  });
});

describe('sameInlineMarkup', () => {
  it('holds for the same spans and links in another order', () => {
    expect(sameInlineMarkup('**a** [b]({{u}})', '[x]({{u}}) **y**')).toBe(true);
  });

  it.each([
    ['a dropped bold span', '**a** b', 'a b'],
    ['another link variable', '[a]({{u}})', '[a]({{v}})'],
    ['an added italic span', 'a b', 'a _b_'],
    ['a malformed translation', '**a**', '**a'],
  ])('refuses %s', (_case, source, translation) => {
    expect(sameInlineMarkup(source, translation)).toBe(false);
  });

  it('reads strings nested in arrays and objects', () => {
    expect(sameInlineMarkup('**Book _now_ today**', '**_Ngay_ dat hom nay**')).toBe(true);
    expect(sameInlineMarkup('**see [a]({{u}}) now**', '**[a]({{u}}) now**')).toBe(true);
    expect(sameInlineMarkup({ items: ['**a**'] }, { items: ['b'] })).toBe(false);
    expect(sameInlineMarkup({ items: ['**a**', 'c'] }, { items: ['d', '**b**'] })).toBe(true);
  });
});
