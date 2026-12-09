import { isRecord } from './linear.ts';

export const ADF_MAX_DEPTH = 100;

type Node = Record<string, unknown>;

const BLOCKS = new Set([
  'doc',
  'paragraph',
  'heading',
  'codeBlock',
  'blockquote',
  'rule',
  'panel',
  'bulletList',
  'orderedList',
  'table',
  'mediaSingle',
  'mediaGroup',
  'blockCard',
]);

const INLINES = new Set([
  'text',
  'hardBreak',
  'mention',
  'emoji',
  'date',
  'inlineCard',
  'status',
  'media',
  'listItem',
  'tableRow',
  'tableCell',
  'tableHeader',
]);

const INDENT = '  ';

function childrenOf(node: Node): unknown[] {
  return Array.isArray(node['content']) ? node['content'] : [];
}

function attr(node: Node, name: string): unknown {
  const attrs = node['attrs'];
  return isRecord(attrs) ? attrs[name] : undefined;
}

function nonEmpty(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isBlock(node: unknown, depth: number): boolean {
  if (!isRecord(node) || depth > ADF_MAX_DEPTH) return false;
  const type = nonEmpty(node['type']);
  if (BLOCKS.has(type)) return true;
  if (INLINES.has(type)) return false;
  const children = childrenOf(node);
  return (
    children.length > 0 && children.every((child) => isBlock(child, depth + 1))
  );
}

function blocks(children: readonly unknown[], depth: number): string[] {
  return children
    .map((child) => render(child, depth))
    .filter((block) => block !== '');
}

function inline(node: Node, depth: number): string {
  return childrenOf(node)
    .map((child) => render(child, depth + 1))
    .join('');
}

function container(node: Node, depth: number): string {
  const children = childrenOf(node);
  if (!children.some((child) => isBlock(child, depth + 1))) {
    return inline(node, depth);
  }
  const runs: unknown[][] = [];
  let run: unknown[] = [];
  for (const child of children) {
    if (isBlock(child, depth + 1)) {
      if (run.length > 0) runs.push(run);
      runs.push([child]);
      run = [];
    } else {
      run.push(child);
    }
  }
  if (run.length > 0) runs.push(run);
  return runs
    .map((each) => blocks(each, depth + 1).join(''))
    .filter((each) => each !== '')
    .join('\n\n');
}

function textOf(node: Node): string {
  const text = nonEmpty(node['text']);
  const marks = Array.isArray(node['marks']) ? node['marks'] : [];
  const link = marks.find(
    (mark): mark is Node => isRecord(mark) && mark['type'] === 'link',
  );
  const href = link === undefined ? '' : nonEmpty(attr(link, 'href'));
  return href === '' || href === text ? text : `${text} (${href})`;
}

function dateOf(node: Node): string {
  const stamp = attr(node, 'timestamp');
  const raw = typeof stamp === 'number' ? String(stamp) : nonEmpty(stamp);
  if (!/^-?[0-9]+$/.test(raw)) return '';
  const at = new Date(Number(raw));
  return Number.isNaN(at.getTime()) ? '' : at.toISOString().slice(0, 10);
}

function indented(lines: string, first: string): string {
  return lines
    .split('\n')
    .map((line, index) => (index === 0 ? first : INDENT) + line)
    .join('\n');
}

function listOf(node: Node, depth: number, ordered: boolean): string {
  const order = attr(node, 'order');
  const start =
    typeof order === 'number' && Number.isSafeInteger(order) && order >= 0
      ? order
      : 1;
  return childrenOf(node)
    .map((item, index) => {
      const prefix = ordered ? `${String(start + index)}. ` : '- ';
      const content = isRecord(item)
        ? blocks(childrenOf(item), depth + 2).join('\n')
        : '';
      return indented(content, prefix);
    })
    .join('\n');
}

function codeOf(node: Node, depth: number): string {
  const language = nonEmpty(attr(node, 'language'));
  const code = inline(node, depth);
  return ['```' + language, ...(code === '' ? [] : [code]), '```'].join('\n');
}

function quoteOf(node: Node, depth: number): string {
  const inner = container(node, depth);
  if (inner === '') return '';
  return inner
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');
}

function cellOf(cell: unknown, depth: number): string {
  if (!isRecord(cell)) return '';
  return container(cell, depth).replaceAll(/\n+/g, ' ').trim();
}

function tableOf(node: Node, depth: number): string {
  return childrenOf(node)
    .map((row) =>
      isRecord(row)
        ? childrenOf(row)
            .map((cell) => cellOf(cell, depth + 2))
            .join(' | ')
        : '',
    )
    .filter((row) => row !== '')
    .join('\n');
}

type Renderer = (node: Node, depth: number) => string;

const nothing: Renderer = () => '';
const attrText: Renderer = (node) => nonEmpty(attr(node, 'text'));
const urlText: Renderer = (node) => nonEmpty(attr(node, 'url'));

const RENDERERS: Readonly<Record<string, Renderer>> = {
  text: textOf,
  hardBreak: () => '\n',
  paragraph: inline,
  heading: inline,
  bulletList: (node, depth) => listOf(node, depth, false),
  orderedList: (node, depth) => listOf(node, depth, true),
  codeBlock: codeOf,
  blockquote: quoteOf,
  rule: () => '---',
  table: tableOf,
  mention: attrText,
  status: attrText,
  emoji: (node) =>
    nonEmpty(attr(node, 'text')) || nonEmpty(attr(node, 'shortName')),
  date: dateOf,
  inlineCard: urlText,
  blockCard: urlText,
  media: nothing,
  mediaGroup: nothing,
  mediaSingle: nothing,
};

function render(node: unknown, depth: number): string {
  if (!isRecord(node) || depth > ADF_MAX_DEPTH) return '';
  const renderer = Object.hasOwn(RENDERERS, nonEmpty(node['type']))
    ? RENDERERS[nonEmpty(node['type'])]
    : undefined;
  return (renderer ?? container)(node, depth);
}

function tidy(text: string): string {
  const lines: string[] = [];
  for (const line of text.split('\n').map((each) => each.trimEnd())) {
    if (line === '' && (lines.length === 0 || lines.at(-1) === '')) continue;
    lines.push(line);
  }
  while (lines.at(-1) === '') lines.pop();
  return lines.join('\n');
}

export function adfToText(doc: unknown): string {
  if (!isRecord(doc) || doc['type'] !== 'doc') return '';
  return tidy(render(doc, 0));
}

const URL_START = /https?:\/\//g;
const BEFORE_URL = /[\s(<["']/;
const URL_END = /[.,;:!?>"']/;

export interface AdfText {
  type: 'text';
  text: string;
  marks?: { type: 'link'; attrs: { href: string } }[];
}

export type AdfInline = AdfText | { type: 'hardBreak' };

export interface AdfDocument {
  type: 'doc';
  version: 1;
  content: { type: 'paragraph'; content: AdfInline[] }[];
}

function count(value: string, character: string): number {
  return value.split(character).length - 1;
}

function trimUrl(url: string): string {
  const unopened = new Map([
    [')', count(url, ')') - count(url, '(')],
    [']', count(url, ']') - count(url, '[')],
  ]);
  let end = url.length;
  while (end > 0) {
    const last = url.charAt(end - 1);
    const extra = unopened.get(last);
    if (extra === undefined ? !URL_END.test(last) : extra <= 0) break;
    if (extra !== undefined) unopened.set(last, extra - 1);
    end -= 1;
  }
  return url.slice(0, end);
}

function urlAt(line: string, start: number): string | undefined {
  if (start > 0 && !BEFORE_URL.test(line[start - 1] ?? '')) return undefined;
  const url = trimUrl(/^\S+/.exec(line.slice(start))?.[0] ?? '');
  const after = url.indexOf('//') + 2;
  return url.length > after ? url : undefined;
}

function lineNodes(line: string): AdfText[] {
  const nodes: AdfText[] = [];
  let from = 0;
  for (const match of line.matchAll(URL_START)) {
    if (match.index < from) continue;
    const url = urlAt(line, match.index);
    if (url === undefined) continue;
    if (match.index > from) {
      nodes.push({ type: 'text', text: line.slice(from, match.index) });
    }
    nodes.push({
      type: 'text',
      text: url,
      marks: [{ type: 'link', attrs: { href: url } }],
    });
    from = match.index + url.length;
  }
  if (from < line.length) nodes.push({ type: 'text', text: line.slice(from) });
  return nodes;
}

function paragraphOf(lines: readonly string[]): AdfInline[] {
  return lines.flatMap((line, index): AdfInline[] => [
    ...(index === 0 ? [] : [{ type: 'hardBreak' as const }]),
    ...lineNodes(line),
  ]);
}

export function adfFromText(text: string): AdfDocument {
  const paragraphs: string[][] = [];
  let current: string[] = [];
  for (const line of text.replaceAll(/\r\n?/g, '\n').split('\n')) {
    if (line.trim() === '') {
      if (current.length > 0) paragraphs.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) paragraphs.push(current);
  return {
    type: 'doc',
    version: 1,
    content:
      paragraphs.length === 0
        ? [{ type: 'paragraph', content: [] }]
        : paragraphs.map((lines) => ({
            type: 'paragraph',
            content: paragraphOf(lines),
          })),
  };
}
