import { describe, expect, it } from 'vitest';
import { adfFromText, adfToText } from './jira-adf.ts';

type Node = Record<string, unknown>;

const text = (value: string, marks?: Node[]): Node =>
  marks === undefined
    ? { type: 'text', text: value }
    : { type: 'text', text: value, marks };

const link = (href: string): Node => ({ type: 'link', attrs: { href } });

describe('adfFromText', () => {
  it('makes one paragraph per block of lines, lines joined by hard breaks', () => {
    expect(adfFromText('one\ntwo\n\n\n  \nthree\r\nfour\rfive')).toEqual({
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [text('one'), { type: 'hardBreak' }, text('two')],
        },
        {
          type: 'paragraph',
          content: [
            text('three'),
            { type: 'hardBreak' },
            text('four'),
            { type: 'hardBreak' },
            text('five'),
          ],
        },
      ],
    });
  });

  it('links URLs, without their final punctuation', () => {
    const linked = (url: string) => text(url, [link(url)]);
    expect(
      adfFromText(
        'See https://x.io/a, (https://x.io/b). <http://y.io> "https://z.io"! https://x.io).',
      ).content[0]?.content,
    ).toEqual([
      text('See '),
      linked('https://x.io/a'),
      text(', ('),
      linked('https://x.io/b'),
      text('). <'),
      linked('http://y.io'),
      text('> "'),
      linked('https://z.io'),
      text('"! '),
      linked('https://x.io'),
      text(').'),
    ]);
  });

  it('links a URL at the start of a line or after a bracket or a quote only', () => {
    expect(
      adfFromText("https://a.io\n[https://b.io] 'https://c.io\nxhttps://d.io")
        .content[0]?.content,
    ).toEqual([
      text('https://a.io', [link('https://a.io')]),
      { type: 'hardBreak' },
      text('['),
      text('https://b.io', [link('https://b.io')]),
      text("] '"),
      text('https://c.io', [link('https://c.io')]),
      { type: 'hardBreak' },
      text('xhttps://d.io'),
    ]);
  });

  it('keeps the closing brackets the URL itself opens', () => {
    const hrefs = (value: string) =>
      adfFromText(value).content[0]?.content.flatMap((node) =>
        node.type === 'text' ? (node.marks ?? []) : [],
      );
    for (const [written, url] of [
      ['https://x.io/(a)', 'https://x.io/(a)'],
      ['(https://x.io/(a)).', 'https://x.io/(a)'],
      ['https://x.io/?f[0]', 'https://x.io/?f[0]'],
      ['[https://x.io/?f[0]]', 'https://x.io/?f[0]'],
      ["'https://x.io/a'", 'https://x.io/a'],
      ['<https://x.io/(a)>', 'https://x.io/(a)'],
    ] as const) {
      expect(hrefs(written)).toEqual([link(url)]);
    }
  });

  it('keeps a scheme with nothing after it as text', () => {
    expect(adfFromText('https:// and https://. too').content).toEqual([
      { type: 'paragraph', content: [text('https:// and https://. too')] },
    ]);
  });

  it('keeps Markdown as text', () => {
    expect(adfFromText('**bold** and `code`\n- item').content).toEqual([
      {
        type: 'paragraph',
        content: [
          text('**bold** and `code`'),
          { type: 'hardBreak' },
          text('- item'),
        ],
      },
    ]);
  });

  it('gives one empty paragraph for an empty or blank text', () => {
    for (const value of ['', '  \n\n \t']) {
      expect(adfFromText(value)).toEqual({
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [] }],
      });
    }
  });

  it('reads back as the text, lines trimmed and blank runs collapsed', () => {
    const samples = [
      'Plain answer.',
      'Line one\nLine two',
      'First block\n\n\n\nSecond block  \nwith trailing spaces   ',
      'Links: https://x.io/a, and (https://x.io/b).\nhttp://y.io/c?d=1&e=2',
      '1. **Format**: CSV\n2. `id` first\n\n- no archived rows',
      '  indented line\n\ttabbed line',
      'Windows\r\nline\r\n\r\nends',
      'Not a link: https:// alone, nor xhttps://x.io',
      'Ünïcödé 😄 — dash',
      'CSV.\n\n— Ada on FactoryDeck',
    ];
    for (const sample of samples) {
      const expected = sample
        .replaceAll(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .replaceAll(/\n{3,}/g, '\n\n');
      expect(adfToText(adfFromText(sample))).toBe(expected);
    }
  });
});
