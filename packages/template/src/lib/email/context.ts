import { escapeHtml, interpolate } from '../variables/interpolate.js';
import type { VariableType } from '../variables/variable-type.js';
import { variableTokens } from '../variables/variable-tokens.js';
import type { Variables } from '../variables/variables.js';
import type { RenderContext, RenderedBlock, RenderProblem } from './block.js';
import type { EmailTheme } from './theme.js';

/** What one render shares across its blocks; `problems` collects as the blocks render. */
export interface RenderState {
  readonly theme: EmailTheme;
  readonly locale: string;
  readonly variables: Variables;
  readonly variableTypes: Readonly<Record<string, VariableType>>;
  readonly problems: RenderProblem[];
}

/** A template that is one token and nothing else, whitespace around it aside. */
const SINGLE_TOKEN = /^\{\{(\w+)\}\}$/;

/** The schemes a link may carry: a page, or an address to write to. A `javascript:` link runs in a webmail tab. */
const LINK_SCHEME = /^(?:https?:|mailto:)/i;

const NO_LINK: RenderedBlock = { html: '', text: '' };

/** The context one block renders through, reporting into `state.problems` under `blockId`. */
export function createRenderContext(
  state: RenderState,
  blockId: string | null,
  lane: (index: number) => RenderedBlock,
): RenderContext {
  const report = (kind: RenderProblem['kind'], name?: string): void => {
    state.problems.push(name === undefined ? { blockId, kind } : { blockId, kind, name });
  };
  const reportMissing = (template: string): void => {
    for (const name of variableTokens(template)) {
      if (state.variables[name] === undefined || state.variables[name] === null) report('variable-missing', name);
    }
  };
  return {
    theme: state.theme,
    locale: state.locale,
    html(template): string {
      reportMissing(template);
      return interpolate(template, state.variables, 'html');
    },
    text(template): string {
      reportMissing(template);
      return interpolate(template, state.variables, 'text');
    },
    href(template): RenderedBlock {
      const name = SINGLE_TOKEN.exec(template.trim())?.[1];
      if (name === undefined || state.variableTypes[name] !== 'url') {
        report('href-not-url-variable', name);
        return NO_LINK;
      }
      const value = state.variables[name];
      if (value === undefined || value === null) {
        report('variable-missing', name);
        return NO_LINK;
      }
      if (!LINK_SCHEME.test(value.trim())) {
        report('href-scheme-refused', name);
        return NO_LINK;
      }
      return { html: escapeHtml(value), text: value };
    },
    lane,
  };
}
