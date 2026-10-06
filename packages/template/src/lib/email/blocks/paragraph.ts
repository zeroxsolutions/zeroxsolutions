import { z } from 'zod';
import { defineBlock } from '../block.js';
import { NARROW } from '../narrow-screen.js';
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
    return { html: row(a, `<div class="${NARROW.text}" style="${textStyle(ctx.theme)}">${ctx.html(c.text)}</div>`), text: `${ctx.text(c.text)}\n\n` };
  },
  sample: { attributes: {}, content: { text: 'Hi {{name}},' }, variableTypes: { name: 'string' } },
});
