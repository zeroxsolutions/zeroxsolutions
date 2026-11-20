/** Message templates: the token grammar every channel shares, the inline markup a text may carry, interpolation and its html escape, redaction, display width. */
export { escapeHtml, interpolate } from './lib/variables/interpolate.js';
export { redactVariables } from './lib/variables/redact.js';
export { sameVariableTokens, VARIABLE_TOKEN, variableTokens } from './lib/variables/variable-tokens.js';
export { VARIABLE_TYPES, type VariableType } from './lib/variables/variable-type.js';
export type { Variables } from './lib/variables/variables.js';
export { displayWidth } from './lib/text/display-width.js';
export {
  type InlineLink,
  type InlineMarkupProblem,
  type InlineRun,
  type InlineText,
  type ParsedInlineMarkup,
  parseInlineMarkup,
  plainInlineText,
  printInlineMarkup,
  sameInlineMarkup,
} from './lib/markup/inline-markup.js';
