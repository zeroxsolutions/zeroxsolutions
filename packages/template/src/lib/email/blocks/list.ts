import { z } from 'zod';
import { defineBlock } from '../block.js';
import { align, blockText, LIST_MAX_ITEMS, readOr, row, spaceAfter, textClassAttribute, textStyle } from './shared.js';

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
      html: row(
        a,
        `<ul${textClassAttribute(ctx.region)} style="margin:0;padding-left:20px;${textStyle(ctx.theme, ctx.region)}">${html}</ul>`,
      ),
      text: `${text}\n\n`,
    };
  },
  sample: { attributes: {}, content: { items: ['Day 1: {{place}}'] }, variableTypes: { place: 'string' } },
});
