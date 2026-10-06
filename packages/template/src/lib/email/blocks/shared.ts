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

/** Body text: 14px in the theme's font, in `color`, the theme's foreground unless a block names another. */
export function textStyle(theme: EmailTheme, color: string = theme.colors.foreground): string {
  return `font-family:${fontStack(theme)};font-size:14px;line-height:20px;color:${color};`;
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
