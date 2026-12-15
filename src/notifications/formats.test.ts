import { describe, expect, it } from 'vitest';
import { type Outgoing, cutDiscord, requestBody } from './formats.ts';
import type { Message } from './types.ts';

const AT = new Date('2026-03-12T10:00:00.000Z');

function outgoing(
  kind: Outgoing['kind'],
  message: Message,
  publicUrl = 'https://deck.example.test',
): Outgoing {
  return {
    kind,
    event: 'merged',
    message,
    project: { id: 7, name: 'Shop & <Co>', slug: 'shop' },
    publicUrl,
    at: AT,
  };
}

const MESSAGE: Message = {
  title: 'Merged #12 <fast> & *safe*',
  lines: ['Line | one', '# not a heading', '- not a list'],
  links: [
    {
      label: 'Pull request | #12',
      url: 'https://git.example.test/pr/12?a=b|c',
    },
    { label: 'Feature [12]', path: '/features/12?project=shop' },
  ],
  data: { issue: '12' },
};

function parsed(body: string): Record<string, unknown> {
  return JSON.parse(body) as Record<string, unknown>;
}

describe('requestBody', () => {
  it('writes the Slack text with the project prefix, escaping and the links on one line', () => {
    expect(parsed(requestBody(outgoing('slack', MESSAGE)))).toEqual({
      text: [
        '*[Shop &amp; &lt;Co&gt;] Merged #12 &lt;fast&gt; &amp; *safe**',
        'Line | one',
        '# not a heading',
        '- not a list',
        '<https://git.example.test/pr/12?a=b%7Cc|Pull request ¦ #12> · <https://deck.example.test/features/12?project=shop|Feature [12]>',
      ].join('\n'),
    });
  });

  it('leaves out the Slack link line with no link, and path links without a public URL', () => {
    const message = { ...MESSAGE, links: [MESSAGE.links[1]!] };
    expect(
      parsed(
        requestBody({ ...outgoing('slack', message), publicUrl: undefined }),
      ),
    ).toEqual({
      text: '*[Shop &amp; &lt;Co&gt;] Merged #12 &lt;fast&gt; &amp; *safe**\nLine | one\n# not a heading\n- not a list',
    });
  });

  it('writes the Discord content with Markdown escaped and mentions turned off', () => {
    expect(parsed(requestBody(outgoing('discord', MESSAGE)))).toEqual({
      content: [
        '**\\[Shop & <Co\\>\\] Merged #12 <fast\\> & \\*safe\\***',
        'Line \\| one',
        '\\# not a heading',
        '\\- not a list',
        '[Pull request \\| #12](<https://git.example.test/pr/12?a=b|c>) · [Feature \\[12\\]](<https://deck.example.test/features/12?project=shop>)',
      ].join('\n'),
      allowed_mentions: { parse: [] },
    });
  });

  it('percent-encodes brackets and parentheses of a Discord link URL', () => {
    const message: Message = {
      title: 'T',
      lines: [],
      links: [{ label: 'x', url: 'https://example.test/a_(b)?q=<1>' }],
      data: {},
    };
    const body = parsed(requestBody(outgoing('discord', message)));
    expect(body['content']).toBe(
      '**\\[Shop & <Co\\>\\] T**\n[x](<https://example.test/a_%28b%29?q=%3C1%3E>)',
    );
  });

  it('writes the generic body with the title alone, absolute links and the queue time', () => {
    expect(parsed(requestBody(outgoing('generic', MESSAGE)))).toEqual({
      event: 'merged',
      project: { id: 7, name: 'Shop & <Co>', slug: 'shop' },
      title: 'Merged #12 <fast> & *safe*',
      lines: MESSAGE.lines,
      links: [
        {
          label: 'Pull request | #12',
          url: 'https://git.example.test/pr/12?a=b|c',
        },
        {
          label: 'Feature [12]',
          url: 'https://deck.example.test/features/12?project=shop',
        },
      ],
      data: { issue: '12' },
      at: '2026-03-12T10:00:00.000Z',
    });
  });

  it('leaves path links out of the generic body without a public URL', () => {
    const body = parsed(
      requestBody({ ...outgoing('generic', MESSAGE), publicUrl: undefined }),
    );
    expect(body['links']).toEqual([
      {
        label: 'Pull request | #12',
        url: 'https://git.example.test/pr/12?a=b|c',
      },
    ]);
  });
});

describe('Discord content over 2000 characters', () => {
  it('drops its links from the last one first', () => {
    const message: Message = {
      title: 'T',
      lines: ['a'.repeat(1900)],
      links: [
        { label: 'one', url: 'https://example.test/1' },
        { label: 'two', url: `https://example.test/${'2'.repeat(100)}` },
      ],
      data: {},
    };
    const content = String(
      parsed(requestBody(outgoing('discord', message)))['content'],
    );
    expect(content.length).toBeLessThanOrEqual(2000);
    expect(content.endsWith('[one](<https://example.test/1>)')).toBe(true);
  });

  it('cuts the text to 1999 code units and an ellipsis once no link is left', () => {
    const message: Message = {
      title: 'T',
      lines: Array.from({ length: 5 }, () => 'b'.repeat(500)),
      links: [{ label: 'one', url: 'https://example.test/1' }],
      data: {},
    };
    const content = String(
      parsed(requestBody(outgoing('discord', message)))['content'],
    );
    expect(content).toHaveLength(2000);
    expect(content.endsWith('b…')).toBe(true);
    expect(content).not.toContain('example.test');
  });

  it('never cuts inside a surrogate pair', () => {
    const cut = cutDiscord(`${'a'.repeat(1998)}😀${'c'.repeat(10)}`);
    expect(cut).toBe(`${'a'.repeat(1998)}…`);
  });

  it('never cuts inside an escape', () => {
    expect(cutDiscord(`${'a'.repeat(1998)}\\*${'c'.repeat(10)}`)).toBe(
      `${'a'.repeat(1998)}…`,
    );
    expect(cutDiscord(`${'a'.repeat(1997)}\\\\${'c'.repeat(10)}`)).toBe(
      `${'a'.repeat(1997)}\\\\…`,
    );
  });

  it('keeps content of 2000 code units as it is', () => {
    const content = 'x'.repeat(2000);
    expect(cutDiscord(content)).toBe(content);
  });
});

describe('the trailing backslashes of a cut Discord message', () => {
  it('drops an odd trailing backslash and keeps an even run', () => {
    expect(cutDiscord('\\'.repeat(10_000))).toBe(`${'\\'.repeat(1998)}…`);
    expect(cutDiscord(`a${'\\'.repeat(10_000)}x`)).toBe(
      `a${'\\'.repeat(1998)}…`,
    );
    expect(cutDiscord(`${'\\'.repeat(10_000)}x`)).toBe(`${'\\'.repeat(1998)}…`);
  });
});
