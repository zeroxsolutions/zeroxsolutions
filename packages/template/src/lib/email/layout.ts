import { escapeHtml } from '../variables/interpolate.js';
import type { RenderedBlock } from './block.js';
import { fontStack, type EmailTheme } from './theme.js';

/** What a layout frames: the blocks already rendered, the inbox lines, and the product's own props. */
export interface LayoutInput<Props> {
  readonly body: RenderedBlock;
  readonly subject: string;
  /** Empty where the template has none. */
  readonly preheader: string;
  readonly locale: string;
  readonly theme: EmailTheme;
  readonly props: Props;
}

/** The frame around the body: the document, the 600px table, the preheader, the header and the footer. */
export type EmailLayout<Props> = (input: LayoutInput<Props>) => RenderedBlock;

/** What the default layout prints that only the product knows. */
export interface DefaultLayoutProps {
  /** A hosted PNG at 2x: mail clients render no SVG, and images are off by default, so the alt text is read first. */
  readonly logo: { readonly url: string; readonly alt: string; readonly width: number };
  /** In the send's locale, top to bottom: legal name and address, support address, the notice. */
  readonly footer: readonly string[];
}

const TABLE = 'role="presentation" cellpadding="0" cellspacing="0"';

/** The design's mail frame: a bordered card, the logo top left, the blocks, then the footer lines under a rule. */
export const defaultLayout: EmailLayout<DefaultLayoutProps> = ({ body, subject, preheader, locale, theme, props }) => {
  const { colors, radius } = theme;
  const footer = props.footer
    .map(
      (line) =>
        `<p style="margin:0 0 4px;font-family:${fontStack(theme)};font-size:12px;line-height:17px;color:${colors.mutedForeground};">${escapeHtml(line)}</p>`,
    )
    .join('');
  const logo = `<img src="${escapeHtml(props.logo.url)}" alt="${escapeHtml(props.logo.alt)}" width="${Math.round(props.logo.width)}" style="display:block;border:0;height:auto;" />`;
  const html = [
    '<!doctype html>',
    `<html lang="${escapeHtml(locale)}">`,
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:${colors.background};">`,
    preheader === ''
      ? ''
      : `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>`,
    `<table ${TABLE} width="100%" style="background:${colors.background};"><tr><td align="center" style="padding:24px 12px;">`,
    `<table ${TABLE} width="600" style="width:100%;max-width:600px;background:${colors.background};border:1px solid ${colors.border};border-radius:${radius}px;">`,
    `<tr><td style="padding:16px;"><table ${TABLE} width="100%">`,
    `<tr><td style="padding:0 0 10px;">${logo}</td></tr>`,
    body.html,
    `<tr><td style="padding:10px 0 0;border-top:1px solid ${colors.border};">${footer}</td></tr>`,
    '</table></td></tr></table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('');
  const text = [body.text.trim(), '', ...props.footer].join('\n').trim();
  return { html, text };
};
