import DOMPurify from 'dompurify';
import { Marked, Renderer, type Token, type Tokens } from 'marked';

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const MAX_HEADING = 6;
const TABLE_LABEL = 'Table';
export const MARKDOWN_TABLE_CLASS = 'fd-markdown-table';
export const UNCHECKED_MARK = '☐';
export const CHECKED_MARK = '☑';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

export function linkTarget(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  return LINK_PROTOCOLS.has(url.protocol) ? href : null;
}

function anchor(href: string, inner: string): string {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${inner}</a>`;
}

function headingLevels(depths: ReadonlySet<number>, base: number) {
  const sorted = [...depths].sort((a, b) => a - b);
  return new Map(
    sorted.map((depth, index) => [
      depth,
      Math.min(MAX_HEADING, base + 1 + index),
    ]),
  );
}

class BlockRenderer extends Renderer {
  private tables = 0;
  private inLink = false;
  private readonly levels: ReadonlyMap<number, number>;
  private readonly tableCount: number;

  constructor(levels: ReadonlyMap<number, number>, tableCount: number) {
    super();
    this.levels = levels;
    this.tableCount = tableCount;
  }

  override html({ text }: Tokens.HTML | Tokens.Tag): string {
    return escapeHtml(text);
  }

  override heading({ tokens, depth }: Tokens.Heading): string {
    const level = this.levels.get(depth) ?? MAX_HEADING;
    return `<h${String(level)}>${this.parser.parseInline(tokens)}</h${String(level)}>\n`;
  }

  override link({ href, tokens }: Tokens.Link): string {
    const outer = this.inLink;
    this.inLink = true;
    const inner = this.parser.parseInline(tokens);
    this.inLink = outer;
    const target = linkTarget(href);
    return target === null || outer ? inner : anchor(target, inner);
  }

  override image({ href, text }: Tokens.Image): string {
    const label = escapeHtml(text === '' ? href : text);
    const target = linkTarget(href);
    return target === null || this.inLink ? label : anchor(target, label);
  }

  override checkbox({ checked }: Tokens.Checkbox): string {
    return `${checked ? CHECKED_MARK : UNCHECKED_MARK} `;
  }

  override table(token: Tokens.Table): string {
    this.tables += 1;
    const label =
      this.tableCount > 1
        ? `${TABLE_LABEL} ${String(this.tables)}`
        : TABLE_LABEL;
    return `<div class="${MARKDOWN_TABLE_CLASS}" role="region" aria-label="${label}" tabindex="0">${super.table(token)}</div>\n`;
  }
}

function survey(tokens: Token[], marked: Marked) {
  const depths = new Set<number>();
  let tables = 0;
  void marked.walkTokens(tokens, (token) => {
    if (token.type === 'heading' && typeof token['depth'] === 'number') {
      depths.add(token['depth']);
    }
    if (token.type === 'table') tables += 1;
  });
  return { depths, tables };
}

export function renderMarkdown(source: string, blockLevel: number): string {
  const marked = new Marked({ gfm: true, breaks: true, async: false });
  const tokens = marked.lexer(source);
  const { depths, tables } = survey(tokens, marked);
  marked.setOptions({
    renderer: new BlockRenderer(headingLevels(depths, blockLevel), tables),
  });
  const html = marked.parser(tokens);
  return DOMPurify.sanitize(`\n${html}`, {
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['img', 'input', 'style', 'form'],
  }).trimStart();
}
