/**
 * The inline markup a text field may carry: `**bold**`, `_italic_` and `[label]({{name}})`. A field stays
 * a string, so the markup is a grammar over it that a template validates, a renderer draws and a
 * translation is checked against.
 */
import { VARIABLE_TOKEN } from '../variables/variable-tokens.js';

export interface InlineText {
  readonly kind: 'text';
  readonly text: string;
  readonly bold: boolean;
  readonly italic: boolean;
}

export interface InlineLink {
  readonly kind: 'link';
  readonly variable: string;
  readonly label: readonly InlineText[];
}

export type InlineRun = InlineText | InlineLink;

export type InlineMarkupProblem =
  | 'marker-unclosed'
  | 'link-unclosed'
  | 'link-target-not-one-token'
  | 'link-label-empty'
  | 'link-nested';

export type ParsedInlineMarkup =
  | { readonly ok: true; readonly runs: readonly InlineRun[] }
  | { readonly ok: false; readonly problem: InlineMarkupProblem; readonly offset: number };

type Refusal = Extract<ParsedInlineMarkup, { ok: false }>;

/** Sticky, so a token is read at one position without scanning ahead; the shared global one cannot be. */
const TOKEN_HERE = new RegExp(VARIABLE_TOKEN.source, 'y');
const LINK_TARGET = /^\(\{\{(\w+)\}\}\)/;
const ESCAPABLE = '*_[]\\';

/** Adds a text run, joining it to the one before when their marks match, so merged runs print and parse back unchanged. */
function pushText<T extends InlineRun>(runs: (InlineText | T)[], text: string, bold: boolean, italic: boolean): void {
  const last = runs.at(-1);
  if (last?.kind === 'text' && last.bold === bold && last.italic === italic) {
    runs[runs.length - 1] = { ...last, text: last.text + text };
  } else {
    runs.push({ kind: 'text', text, bold, italic });
  }
}

function refuse(problem: InlineMarkupProblem, offset: number): Refusal {
  return { ok: false, problem, offset };
}

function tokenAt(source: string, index: number): string | undefined {
  TOKEN_HERE.lastIndex = index;
  return TOKEN_HERE.exec(source)?.[0];
}

/** The index of the `]` that closes a label opened before `from`, or the refusal that stops the search. */
function labelEnd(source: string, from: number, base: number): number | Refusal {
  let index = from;
  while (index < source.length) {
    const token = tokenAt(source, index);
    if (token) index += token.length;
    else if (source[index] === '\\' && ESCAPABLE.includes(source[index + 1] ?? '')) index += 2;
    else if (source[index] === '[') return refuse('link-nested', base + index);
    else if (source[index] === ']') return index;
    else index += 1;
  }
  return refuse('link-unclosed', base + from - 1);
}

/** Whole-string parse; `base` is where `source` starts in the string the caller was given, for offsets. */
function parseRuns(source: string, base: number): ParsedInlineMarkup {
  const runs: InlineRun[] = [];
  let buffer = '';
  let boldAt = -1;
  let italicAt = -1;

  const flush = (): void => {
    if (buffer === '') return;
    pushText(runs, buffer, boldAt >= 0, italicAt >= 0);
    buffer = '';
  };

  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const token = tokenAt(source, index);
    if (token) {
      buffer += token;
      index += token.length;
    } else if (char === '\\' && ESCAPABLE.includes(source[index + 1] ?? '')) {
      buffer += source[index + 1];
      index += 2;
    } else if (char === '*' && source[index + 1] === '*') {
      flush();
      boldAt = boldAt >= 0 ? -1 : base + index;
      index += 2;
    } else if (char === '_') {
      flush();
      italicAt = italicAt >= 0 ? -1 : base + index;
      index += 1;
    } else if (char === '[') {
      const end = labelEnd(source, index + 1, base);
      if (typeof end !== 'number') return end;
      const label = parseRuns(source.slice(index + 1, end), base + index + 1);
      if (!label.ok) return label;
      if (label.runs.length === 0) return refuse('link-label-empty', base + index);
      const target = LINK_TARGET.exec(source.slice(end + 1));
      if (!target) return refuse('link-target-not-one-token', base + end + 1);
      flush();
      // A mark opened around the link belongs to the label, the one place a link's text lives.
      const outerBold = boldAt >= 0;
      const outerItalic = italicAt >= 0;
      const folded: InlineText[] = [];
      for (const run of label.runs as readonly InlineText[]) {
        pushText(folded, run.text, run.bold || outerBold, run.italic || outerItalic);
      }
      runs.push({ kind: 'link', variable: target[1], label: folded });
      index = end + 1 + target[0].length;
    } else {
      buffer += char;
      index += 1;
    }
  }
  flush();

  const open = [boldAt, italicAt].filter((at) => at >= 0);
  if (open.length > 0) return refuse('marker-unclosed', Math.min(...open));
  return { ok: true, runs };
}

/** Reads `source` into runs, or says what is wrong with it and where. */
export function parseInlineMarkup(source: string): ParsedInlineMarkup {
  return parseRuns(source, 0);
}

/** Text with its markers escaped, a `{{name}}` token left whole so the `_` inside it is not escaped. */
function escapeText(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const token = tokenAt(text, index);
    if (token) {
      out += token;
      index += token.length;
    } else {
      out += ESCAPABLE.includes(text[index]) ? `\\${text[index]}` : text[index];
      index += 1;
    }
  }
  return out;
}

function printText(run: InlineText): string {
  let out = escapeText(run.text);
  if (run.italic) out = `_${out}_`;
  if (run.bold) out = `**${out}**`;
  return out;
}

/** The source that parses back to `runs`. */
export function printInlineMarkup(runs: readonly InlineRun[]): string {
  return runs
    .map((run) =>
      run.kind === 'text' ? printText(run) : `[${run.label.map(printText).join('')}]({{${run.variable}}})`,
    )
    .join('');
}

function plainRuns(runs: readonly InlineRun[]): string {
  return runs.map((run) => (run.kind === 'text' ? run.text : run.label.map((part) => part.text).join(''))).join('');
}

/** What a reader sees: markers dropped, escapes resolved, a link as its label. A malformed source is returned as written. */
export function plainInlineText(source: string): string {
  const parsed = parseInlineMarkup(source);
  return parsed.ok ? plainRuns(parsed.runs) : source;
}

/** The strings `value` holds, reading arrays and objects. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

/**
 * One entry per bold span, italic span and link, or undefined when a string is malformed. A span is
 * counted where its mark turns on along the flat text, a link's label included, so a span that wraps a
 * link or a word counts once however the runs inside it split.
 */
function marks(value: unknown): string[] | undefined {
  const entries: string[] = [];
  for (const source of strings(value)) {
    const parsed = parseInlineMarkup(source);
    if (!parsed.ok) return undefined;
    let bold = false;
    let italic = false;
    for (const run of parsed.runs) {
      if (run.kind === 'link') entries.push(`link:${run.variable}`);
      for (const text of run.kind === 'text' ? [run] : run.label) {
        if (text.bold && !bold) entries.push('bold');
        if (text.italic && !italic) entries.push('italic');
        bold = text.bold;
        italic = text.italic;
      }
    }
  }
  return entries.sort();
}

/** Whether `translation` carries the bold spans, italic spans and links `source` does; order is not compared, and a malformed side is never the same. */
export function sameInlineMarkup(source: unknown, translation: unknown): boolean {
  const left = marks(source);
  const right = marks(translation);
  return left !== undefined && right !== undefined && left.join('\n') === right.join('\n');
}
