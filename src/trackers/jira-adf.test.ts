import { describe, expect, it } from 'vitest';
import { adfToText } from './jira-adf.ts';

type Node = Record<string, unknown>;

const text = (value: string, marks?: Node[]): Node =>
  marks === undefined
    ? { type: 'text', text: value }
    : { type: 'text', text: value, marks };
const para = (...content: Node[]): Node => ({ type: 'paragraph', content });
const doc = (...content: Node[]): Node => ({
  type: 'doc',
  version: 1,
  content,
});
const item = (...content: Node[]): Node => ({ type: 'listItem', content });
const bullets = (...items: Node[]): Node => ({
  type: 'bulletList',
  content: items,
});
const link = (href: string): Node => ({ type: 'link', attrs: { href } });

describe('adfToText', () => {
  it('separates blocks by one blank line and gives a heading its text alone', () => {
    expect(
      adfToText(
        doc(
          { type: 'heading', attrs: { level: 2 }, content: [text('Scope')] },
          para(text('First '), text('line', [{ type: 'strong' }])),
          { type: 'rule' },
          {
            type: 'panel',
            attrs: { panelType: 'info' },
            content: [para(text('Note'))],
          },
        ),
      ),
    ).toBe('Scope\n\nFirst line\n\n---\n\nNote');
  });

  it('writes a link as text (href) unless its text is its URL, and keeps the text of other marks', () => {
    expect(
      adfToText(
        doc(
          para(
            text('the spec', [link('https://x.io/spec'), { type: 'em' }]),
            text(' and '),
            text('https://x.io', [link('https://x.io')]),
            text(' in '),
            text('code', [{ type: 'code' }]),
            text(' red', [{ type: 'textColor', attrs: { color: '#f00' } }]),
          ),
        ),
      ),
    ).toBe('the spec (https://x.io/spec) and https://x.io in code red');
  });

  it('turns a hard break into a line break', () => {
    expect(
      adfToText(doc(para(text('one'), { type: 'hardBreak' }, text('two')))),
    ).toBe('one\ntwo');
  });

  it('writes bullet and ordered lists, from the order, with nested lists indented', () => {
    expect(
      adfToText(
        doc(
          bullets(
            item(para(text('Alpha'))),
            item(
              para(text('Beta')),
              bullets(item(para(text('Inner'))), item(para(text('Deeper')))),
            ),
          ),
          {
            type: 'orderedList',
            attrs: { order: 3 },
            content: [
              item(para(text('Third'))),
              item(para(text('Fourth')), para(text('more'))),
            ],
          },
          { type: 'orderedList', content: [item(para(text('One')))] },
        ),
      ),
    ).toBe(
      [
        '- Alpha',
        '- Beta',
        '  - Inner',
        '  - Deeper',
        '',
        '3. Third',
        '4. Fourth',
        '  more',
        '',
        '1. One',
      ].join('\n'),
    );
  });

  it('indents a list nested two levels by four spaces', () => {
    expect(
      adfToText(
        doc(
          bullets(
            item(
              para(text('a')),
              bullets(item(para(text('b')), bullets(item(para(text('c')))))),
            ),
          ),
        ),
      ),
    ).toBe('- a\n  - b\n    - c');
  });

  it('fences a code block, with its language when set', () => {
    expect(
      adfToText(
        doc(
          {
            type: 'codeBlock',
            attrs: { language: 'ts' },
            content: [text('const a = 1;\nconst b = 2;')],
          },
          { type: 'codeBlock', content: [text('plain')] },
        ),
      ),
    ).toBe('```ts\nconst a = 1;\nconst b = 2;\n```\n\n```\nplain\n```');
  });

  it('starts quoted lines with > and a blank quoted line with > alone', () => {
    expect(
      adfToText(
        doc({
          type: 'blockquote',
          content: [
            para(text('first'), { type: 'hardBreak' }, text('second')),
            para(text('third')),
          ],
        }),
      ),
    ).toBe('> first\n> second\n>\n> third');
  });

  it('writes mentions, emojis, dates, cards and statuses', () => {
    expect(
      adfToText(
        doc(
          para(
            { type: 'mention', attrs: { id: 'a1', text: '@Ana' } },
            text(' '),
            { type: 'emoji', attrs: { shortName: ':smile:', text: '😄' } },
            { type: 'emoji', attrs: { shortName: ':wave:' } },
            text(' '),
            { type: 'date', attrs: { timestamp: '1764460800000' } },
            text(' '),
            { type: 'inlineCard', attrs: { url: 'https://x.io/a' } },
            text(' '),
            { type: 'status', attrs: { text: 'DONE', color: 'green' } },
          ),
          { type: 'blockCard', attrs: { url: 'https://x.io/b' } },
        ),
      ),
    ).toBe('@Ana 😄:wave: 2025-11-30 https://x.io/a DONE\n\nhttps://x.io/b');
  });

  it('gives nothing for a mention, date or card missing its value', () => {
    expect(
      adfToText(
        doc(
          para(
            text('['),
            { type: 'mention', attrs: { id: 'a1' } },
            { type: 'date', attrs: { timestamp: 'soon' } },
            { type: 'date', attrs: {} },
            { type: 'inlineCard', attrs: {} },
            { type: 'emoji', attrs: {} },
            text(']'),
          ),
          { type: 'blockCard', attrs: { data: {} } },
        ),
      ),
    ).toBe('[]');
  });

  it('writes a table one row per line, cells joined by |, line breaks as spaces', () => {
    const cell = (type: string, ...content: Node[]): Node => ({
      type,
      content,
    });
    expect(
      adfToText(
        doc({
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                cell('tableHeader', para(text('Name'))),
                cell('tableHeader', para(text('Value'))),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(
                  'tableCell',
                  para(text('a'), { type: 'hardBreak' }, text('b')),
                ),
                cell('tableCell', para(text('1')), para(text('2'))),
              ],
            },
          ],
        }),
      ),
    ).toBe('Name | Value\na b | 1 2');
  });

  it('gives nothing for media, and the children of an unknown node', () => {
    expect(
      adfToText(
        doc(
          {
            type: 'mediaSingle',
            content: [{ type: 'media', attrs: { id: 'm1' } }],
          },
          { type: 'mediaGroup', content: [{ type: 'media' }] },
          para(text('a'), { type: 'placeholder', content: [text('b')] }),
          {
            type: 'expand',
            attrs: { title: 'More' },
            content: [para(text('c')), para(text('d'))],
          },
        ),
      ),
    ).toBe('ab\n\nc\n\nd');
  });

  it('trims trailing spaces, collapses blank lines and drops blank edges', () => {
    expect(
      adfToText(
        doc(
          para(),
          para(text('one  '), { type: 'hardBreak' }, { type: 'hardBreak' }),
          para(),
          { type: 'codeBlock', content: [text('x\n\n\n\ny')] },
          para(text('   ')),
        ),
      ),
    ).toBe('one\n\n```\nx\n\ny\n```');
  });

  it('gives nothing for nodes nested deeper than 100 levels', () => {
    let deep: Node = text('too deep');
    for (let level = 0; level < 101; level += 1) {
      deep = { type: 'wrapper', content: [deep] };
    }
    let kept: Node = text('kept');
    for (let level = 0; level < 99; level += 1) {
      kept = { type: 'wrapper', content: [kept] };
    }
    expect(adfToText(doc(deep))).toBe('');
    expect(adfToText(doc(kept))).toBe('kept');
  });

  it('gives an empty text for what is not a document', () => {
    for (const value of [
      null,
      undefined,
      'text',
      42,
      [],
      { type: 'paragraph', content: [text('a')] },
      { content: [para(text('a'))] },
    ]) {
      expect(adfToText(value)).toBe('');
    }
    expect(adfToText({ type: 'doc', content: 'nope' })).toBe('');
  });
});
