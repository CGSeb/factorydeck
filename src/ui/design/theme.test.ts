// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WHITE, contrastRatio } from '../colors.ts';
import {
  DARK_QUERY,
  THEME_KEY,
  applyTheme,
  nextTheme,
  readTheme,
  resolveTheme,
  writeTheme,
} from './theme.ts';
import { blockStorage } from '../../test/blocked-storage.ts';
import { colorTokens, parseTokens, tokenValues } from './tokens.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const light = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');
const dark = readFileSync(join(import.meta.dirname, 'theme-dark.css'), 'utf8');
const darkTokens = tokenValues(dark);

function token(name: string): string {
  const value = darkTokens.get(name);
  if (value === undefined) throw new Error(`${name} is not defined`);
  return value;
}

const PAIRS: [text: string, background: string][] = [
  ['--fd-success', '--fd-success-bg'],
  ['--fd-warning', '--fd-warning-bg'],
  ['--fd-info', '--fd-info-bg'],
  ['--fd-danger', '--fd-danger-bg'],
  ['--fd-danger', '--fd-surface-2'],
  ['--fd-success', '--fd-surface-2'],
  ['--fd-neutral', '--fd-neutral-bg'],
  ['--fd-banner-ink', '--fd-warning-bg'],
  ['--fd-accent-ink', '--fd-accent-soft'],
  ...['--fd-ink', '--fd-ink-2', '--fd-muted'].flatMap((text) =>
    ['--fd-page', '--fd-surface', '--fd-surface-2'].map(
      (background): [string, string] => [text, background],
    ),
  ),
  ['--fd-accent-ink', '--fd-surface'],
  ['--fd-on-accent', '--fd-accent'],
  ['--fd-link', '--fd-surface'],
  ['--fd-link', '--fd-surface-2'],
  ['--fd-ink', '--fd-field-bg'],
  ['--fd-surface', '--fd-ink'],
  ['--fd-surface', '--fd-danger-strong'],
  ['--fd-tooltip-ink', '--fd-tooltip-bg'],
  ['--fd-tooltip-muted', '--fd-tooltip-bg'],
  ['--fd-logo-mark', '--fd-logo-tile'],
  ['--fd-pill-ready', '--fd-pill-ready-bg'],
  ['--fd-pill-working', '--fd-pill-working-bg'],
  ['--fd-pill-review', '--fd-pill-review-bg'],
  ['--fd-pill-merged', '--fd-pill-merged-bg'],
  ['--fd-page', '--fd-link'],
];

function mockDark(matches: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === DARK_QUERY && matches,
        media: query,
      }) as MediaQueryList,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('dark theme tokens', () => {
  it('only redefines the colour and shadow tokens, under data-theme="dark"', () => {
    expect(dark.trim()).toMatch(/^:root\[data-theme='dark'\]\s*\{[^}]*\}$/);
    expect(dark).toMatch(/color-scheme:\s*dark;/);
    const expected = [
      ...colorTokens(parseTokens(light)).map(({ name }) => name),
      '--fd-shadow-pop',
      '--fd-shadow-tooltip',
      '--fd-shadow-thumb',
    ].sort();
    expect([...darkTokens.keys()].sort()).toEqual(expected);
    expect(parseTokens(dark)).toHaveLength(expected.length);
  });

  it.each(PAIRS)('%s on %s reaches 4.5:1', (text, background) => {
    expect(
      contrastRatio(token(text), token(background)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps white text on the accent at 4.5:1', () => {
    expect(contrastRatio(WHITE, token('--fd-accent'))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it.each(['--fd-page', '--fd-surface', '--fd-surface-2'])(
    'draws the focus ring at 3:1 on %s',
    (background) => {
      expect(
        contrastRatio(token('--fd-focus'), token(background)),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it('draws every outline and box-shadow ring of src/ui with --fd-focus, never --fd-accent', () => {
    const uiRoot = join(ROOT, 'src', 'ui');
    const sources = readdirSync(uiRoot, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(css|tsx?)$/.test(file))
      .filter((file) => !/\.(test|stories)\.tsx?$/.test(file));
    const rings = sources.flatMap((file) =>
      readFileSync(join(uiRoot, file), 'utf8')
        .split('\n')
        .filter((line) => /outline:|0 0 0 \d+px/.test(line))
        .filter((line) => line.includes('var(--fd-')),
    );
    expect(rings.length).toBeGreaterThan(0);
    expect(rings.filter((line) => /--fd-accent\b/.test(line))).toEqual([]);
  });

  it.each(['backlog', 'ready', 'working', 'review', 'merged'])(
    'keeps the %s stage dot at 3:1 on the surface',
    (stage) => {
      expect(
        contrastRatio(token(`--fd-stage-${stage}`), token('--fd-surface')),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it('maps the mockup red #C4453A to no token', () => {
    expect([...darkTokens.values()]).not.toContain('#c4453a');
  });

  it.each([
    ['src/ui/main.tsx', './design/theme-dark.css'],
    ['.storybook/preview.ts', '../src/ui/design/theme-dark.css'],
  ])('is imported once by %s', (file, path) => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    expect(source.split(`import '${path}';`)).toHaveLength(2);
  });
});

describe('theme choice', () => {
  it('cycles system, light, dark', () => {
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });

  it('resolves system from the colour scheme of the device', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('keeps light and dark in localStorage and forgets system', () => {
    writeTheme('dark');
    expect(window.localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(readTheme()).toBe('dark');
    writeTheme('system');
    expect(window.localStorage.getItem(THEME_KEY)).toBeNull();
    expect(readTheme()).toBe('system');
  });

  it('reads system from an unknown value or a throwing localStorage', () => {
    window.localStorage.setItem(THEME_KEY, 'sepia');
    expect(readTheme()).toBe('system');
    blockStorage('getItem');
    expect(readTheme()).toBe('system');
  });

  it('sets data-theme on the root element', () => {
    mockDark(true);
    applyTheme('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    mockDark(false);
    applyTheme('system');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('is applied before the first paint by index.html, from the same key', () => {
    const html = readFileSync(join(ROOT, 'src/ui/index.html'), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain(`localStorage.getItem('${THEME_KEY}')`);
    expect(head).toContain(`matchMedia('${DARK_QUERY}')`);
    expect(head).toContain('document.documentElement.dataset.theme');
  });
});

describe('logo tokens', () => {
  it('keeps the same tile and mark colours in both themes', () => {
    const lightTokens = tokenValues(light);
    for (const name of ['--fd-logo-tile', '--fd-logo-mark']) {
      expect(darkTokens.get(name)).toBe(lightTokens.get(name));
    }
    expect(lightTokens.get('--fd-logo-tile')).toBe('#0f766e');
    expect(lightTokens.get('--fd-logo-mark')).toBe('#ffffff');
  });
});
