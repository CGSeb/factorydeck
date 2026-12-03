// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { linkTarget, renderMarkdown } from './markdown.ts';

function rendered(source: string, blockLevel = 2): HTMLElement {
  const element = document.createElement('div');
  element.innerHTML = renderMarkdown(source, blockLevel);
  return element;
}

describe('renderMarkdown', () => {
  it('renders GitHub-flavoured Markdown with a single line break as a break', () => {
    const element = rendered('First **bold** line\nsecond ~~old~~ line');
    expect(element.querySelector('p')?.innerHTML).toBe(
      'First <strong>bold</strong> line<br>second <del>old</del> line',
    );
  });

  it('shows raw HTML as text and lets none of it reach the page', () => {
    const element = rendered(
      [
        'Keep <NNN> and <b>bold</b> as typed <img src=x onerror="alert(1)">',
        '',
        '<script>window.ran = true</script>',
        '',
        '<div onclick="alert(1)">block</div>',
      ].join('\n'),
    );
    expect(element.querySelector('p')?.textContent).toBe(
      'Keep <NNN> and <b>bold</b> as typed <img src=x onerror="alert(1)">',
    );
    expect(element.textContent).toContain('<script>window.ran = true</script>');
    expect(element.textContent).toContain(
      '<div onclick="alert(1)">block</div>',
    );
    expect(
      element.querySelectorAll(
        'b, nnn, img, script, div, [onclick], [onerror]',
      ),
    ).toHaveLength(0);
  });

  it('keeps raw HTML in code as code', () => {
    const element = rendered('`<b>` and\n\n```\n<i>x</i>\n```');
    expect(element.querySelector('p code')?.textContent).toBe('<b>');
    expect(element.querySelector('pre code')?.textContent).toBe('<i>x</i>\n');
    expect(element.querySelectorAll('b, i')).toHaveLength(0);
  });

  it('keeps only absolute http, https and mailto links, opened in a new tab', () => {
    const element = rendered(
      [
        '[web](https://example.com/a) [plain](http://example.com/b)',
        '[mail](mailto:dev@example.com) <https://auto.example.com>',
        '[relative](/jobs/3) [anchor](#questions) [script](javascript:alert(1))',
        '[data](data:text/html,hi) [proto](//example.com/x)',
      ].join('\n'),
    );
    const links = [...element.querySelectorAll('a')];
    expect(
      links.map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['web', 'https://example.com/a'],
      ['plain', 'http://example.com/b'],
      ['mail', 'mailto:dev@example.com'],
      ['https://auto.example.com', 'https://auto.example.com'],
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noreferrer');
    }
    expect(element.textContent).toContain('relative anchor script');
    expect(element.textContent).toContain('data proto');
  });

  it('renders an image inside a link as the text of that one link', () => {
    const element = rendered(
      '[![Build badge](https://example.com/badge.svg)](https://example.com/ci) [![](https://example.com/b.svg)](/relative)',
    );
    const links = [...element.querySelectorAll('a')];
    expect(
      links.map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([['Build badge', 'https://example.com/ci']]);
    expect(element.querySelectorAll('a a, img')).toHaveLength(0);
    expect(element.textContent).toContain('https://example.com/b.svg');
  });

  it('renders an image as a link to its URL, with no img', () => {
    const element = rendered(
      '![The board](https://example.com/board.png) ![](https://example.com/x.png) ![local](/x.png)',
    );
    expect(element.querySelectorAll('img')).toHaveLength(0);
    const links = [...element.querySelectorAll('a')];
    expect(
      links.map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['The board', 'https://example.com/board.png'],
      ['https://example.com/x.png', 'https://example.com/x.png'],
    ]);
    expect(element.textContent).toContain('local');
  });

  it('renders task-list items with text marks, not checkboxes', () => {
    const element = rendered('- [ ] To do\n- [x] Done\n- Plain');
    expect(element.querySelectorAll('input')).toHaveLength(0);
    expect(
      [...element.querySelectorAll('li')].map((item) => item.textContent),
    ).toEqual(['☐ To do', '☑ Done', 'Plain']);
  });

  it('starts the headings just below the block, one step per level, with no gap', () => {
    const element = rendered('# One\n\n### Three\n\n# Again\n\n###### Six', 2);
    expect(
      [...element.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) => [
        heading.tagName,
        heading.textContent,
      ]),
    ).toEqual([
      ['H3', 'One'],
      ['H4', 'Three'],
      ['H3', 'Again'],
      ['H5', 'Six'],
    ]);
  });

  it('caps the headings at h6', () => {
    const element = rendered('## Two\n\n### Three\n\n#### Four', 4);
    expect(
      [...element.querySelectorAll('h5, h6')].map((heading) => heading.tagName),
    ).toEqual(['H5', 'H6', 'H6']);
  });

  it('wraps a single table in a focusable region named Table', () => {
    const element = rendered('| a | b |\n| - | - |\n| 1 | 2 |');
    const region = element.querySelector('[role="region"]');
    expect(region?.getAttribute('aria-label')).toBe('Table');
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(region?.querySelector('table td')?.textContent).toBe('1');
  });

  it('numbers the tables when there are several', () => {
    const table = '| a |\n| - |\n| 1 |';
    const element = rendered(`${table}\n\ntext\n\n${table}`);
    expect(
      [...element.querySelectorAll('[role="region"]')].map((region) =>
        region.getAttribute('aria-label'),
      ),
    ).toEqual(['Table 1', 'Table 2']);
  });
});

describe('linkTarget', () => {
  it('keeps absolute http, https and mailto URLs only', () => {
    expect(linkTarget('https://example.com')).toBe('https://example.com');
    expect(linkTarget('MAILTO:dev@example.com')).toBe('MAILTO:dev@example.com');
    expect(linkTarget('JavaScript:alert(1)')).toBeNull();
    expect(linkTarget('/relative')).toBeNull();
    expect(linkTarget('#anchor')).toBeNull();
    expect(linkTarget('')).toBeNull();
  });
});
