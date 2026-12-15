import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WHITE, contrastRatio } from '../colors.ts';
import { colorTokens, parseTokens, tokenValues } from './tokens.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');
const tokens = tokenValues(css);

const EXPECTED: Record<string, string> = {
  '--fd-ink': '#10211c',
  '--fd-ink-2': '#2e4640',
  '--fd-muted': '#4a5c56',
  '--fd-page': '#f2f4f3',
  '--fd-surface': '#ffffff',
  '--fd-surface-2': '#f6f8f7',
  '--fd-overlay': 'rgba(16, 24, 23, 0.45)',
  '--fd-shadow-pop':
    '0 1px 2px rgba(16, 24, 23, 0.06), 0 8px 24px rgba(16, 24, 23, 0.12)',
  '--fd-shadow-tooltip': '0 8px 24px rgba(16, 24, 23, 0.18)',
  '--fd-shadow-thumb': '0 1px 3px rgba(16, 24, 23, 0.18)',
  '--fd-border': '#d5ded9',
  '--fd-border-2': '#e5ebe8',
  '--fd-line': '#edf1ef',
  '--fd-field-border': '#cfd8d5',
  '--fd-field-bg': '#ffffff',
  '--fd-accent': '#0f3b32',
  '--fd-accent-soft': '#e3eeeb',
  '--fd-accent-ink': '#0b3f3a',
  '--fd-on-accent': '#ffffff',
  '--fd-link': '#0b5f58',
  '--fd-link-hover': '#063f3a',
  '--fd-focus': '#0f3b32',
  '--fd-success-bg': '#e2f3ec',
  '--fd-success': '#14593a',
  '--fd-warning-bg': '#fdf0da',
  '--fd-warning': '#7a4a00',
  '--fd-info-bg': '#e3ecfb',
  '--fd-info': '#1d4c9f',
  '--fd-danger-bg': '#fbe1de',
  '--fd-danger': '#8a1c12',
  '--fd-neutral-bg': '#eef1f0',
  '--fd-neutral': '#3c4846',
  '--fd-danger-strong': '#a1291f',
  '--fd-banner-border': '#f0d6a8',
  '--fd-banner-ink': '#4d2c00',
  '--fd-stage-backlog': '#7f918b',
  '--fd-stage-ready': '#4f8f78',
  '--fd-stage-working': '#2f66c8',
  '--fd-stage-review': '#b87a14',
  '--fd-stage-merged': '#0f3b32',
  '--fd-pill-ready-bg': '#b8c9c2',
  '--fd-pill-ready': '#16221f',
  '--fd-pill-working-bg': '#2f66c8',
  '--fd-pill-working': '#ffffff',
  '--fd-pill-review-bg': '#e09b2d',
  '--fd-pill-review': '#16221f',
  '--fd-pill-merged-bg': '#2c7a64',
  '--fd-pill-merged': '#ffffff',
  '--fd-kind-cache-read': '#0f766e',
  '--fd-kind-cache-write': '#5fb3a6',
  '--fd-kind-input': '#b9d8d2',
  '--fd-kind-output': '#17201f',
  '--fd-chart-bar': '#17201f',
  '--fd-tooltip-bg': '#17201f',
  '--fd-tooltip-ink': '#ffffff',
  '--fd-tooltip-muted': '#b9c4c1',
  '--fd-tooltip-line': '#3a4644',
  '--fd-logo-tile': '#0f766e',
  '--fd-logo-mark': '#ffffff',
  '--fd-font-body': "'Albert Sans Variable', system-ui, sans-serif",
  '--fd-font-display': "'Albert Sans Variable', system-ui, sans-serif",
  '--fd-font-mono': "ui-monospace, 'SFMono-Regular', Menlo, monospace",
  '--fd-text-xs': '12px',
  '--fd-text-sm': '13px',
  '--fd-text-md': '14px',
  '--fd-text-lg': '15px',
  '--fd-title-sm': '18px',
  '--fd-title-md': '28px',
  '--fd-title-lg': '32px',
  '--fd-figure': '40px',
  '--fd-title-dialog': '20px',
  '--fd-space-1': '4px',
  '--fd-space-2': '8px',
  '--fd-space-3': '12px',
  '--fd-space-4': '16px',
  '--fd-space-5': '20px',
  '--fd-space-6': '24px',
  '--fd-space-7': '28px',
  '--fd-space-8': '32px',
  '--fd-radius-sm': '6px',
  '--fd-radius-option': '8px',
  '--fd-radius-button': '9px',
  '--fd-radius-switch': '12px',
  '--fd-radius-card': '10px',
  '--fd-radius-panel': '14px',
  '--fd-radius-aside': '16px',
  '--fd-radius-dialog': '18px',
  '--fd-radius-header': '18px',
  '--fd-radius-pill': '999px',
  '--fd-page-max': '1360px',
  '--fd-gutter': '24px',
  '--fd-topbar-height': '60px',
  '--fd-sidebar-width': '232px',
  '--fd-sidebar-collapsed': '64px',
  '--fd-control-height': '40px',
  '--fd-button-height': '32px',
  '--fd-page-action-height': '44px',
  '--fd-motion-press': '120ms',
  '--fd-motion-state': '200ms',
  '--fd-motion-open': '360ms',
  '--fd-motion-close': '280ms',
  '--fd-motion-appear': '320ms',
  '--fd-motion-stagger': '35ms',
  '--fd-motion-dialog-open': '260ms',
  '--fd-motion-dialog-close': '180ms',
  '--fd-motion-menu-open': '180ms',
  '--fd-motion-menu-close': '120ms',
  '--fd-motion-slide': '340ms',
  '--fd-motion-swap': '240ms',
  '--fd-press-scale': '0.97',
  '--fd-ease': 'ease',
  '--fd-ease-panel': 'cubic-bezier(0.22, 0.61, 0.36, 1)',
  '--fd-ease-appear': 'cubic-bezier(0.2, 0.7, 0.2, 1)',
};

function token(name: string): string {
  const value = tokens.get(name);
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
  ...['--fd-ink', '--fd-ink-2', '--fd-muted'].flatMap((text) =>
    ['--fd-page', '--fd-surface', '--fd-surface-2'].map(
      (background): [string, string] => [text, background],
    ),
  ),
  ['--fd-link', '--fd-surface'],
  ['--fd-accent-ink', '--fd-surface'],
  ['--fd-on-accent', '--fd-accent'],
  ['--fd-tooltip-ink', '--fd-tooltip-bg'],
  ['--fd-tooltip-muted', '--fd-tooltip-bg'],
  ['--fd-logo-mark', '--fd-logo-tile'],
  ['--fd-pill-ready', '--fd-pill-ready-bg'],
  ['--fd-pill-working', '--fd-pill-working-bg'],
  ['--fd-pill-review', '--fd-pill-review-bg'],
  ['--fd-pill-merged', '--fd-pill-merged-bg'],
];

describe('design tokens', () => {
  it('defines exactly the design tokens, on :root', () => {
    expect(css.trim()).toMatch(/^:root\s*\{[^}]*\}$/);
    expect(Object.fromEntries(tokens)).toEqual(EXPECTED);
    expect(parseTokens(css)).toHaveLength(Object.keys(EXPECTED).length);
  });

  it('lists the colour tokens', () => {
    const names = colorTokens(parseTokens(css)).map(({ name }) => name);
    expect(names).toContain('--fd-overlay');
    expect(names).toContain('--fd-tooltip-line');
    expect(names).not.toContain('--fd-font-body');
    expect(names).toHaveLength(56);
  });

  it.each(PAIRS)('%s on %s reaches 4.5:1', (text, background) => {
    expect(
      contrastRatio(token(text), token(background)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['--fd-accent', '--fd-danger-strong'])(
    'white on %s reaches 4.5:1',
    (background) => {
      expect(contrastRatio(WHITE, token(background))).toBeGreaterThanOrEqual(
        4.5,
      );
    },
  );

  it.each([
    ['src/ui/main.tsx', './design/tokens.css'],
    ['.storybook/preview.ts', '../src/ui/design/tokens.css'],
  ])('is imported once by %s, with the fonts', (file, path) => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const module of [path, '@fontsource-variable/albert-sans']) {
      expect(source.split(`import '${module}';`)).toHaveLength(2);
    }
    expect(source).not.toContain('@fontsource-variable/inter');
    expect(source).not.toContain('@fontsource-variable/space-grotesk');
  });

  it('bundles Albert Sans and no other font package', () => {
    const manifest = JSON.parse(
      readFileSync(join(ROOT, 'package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    expect(
      Object.keys(manifest.dependencies).filter((name) =>
        name.startsWith('@fontsource'),
      ),
    ).toEqual(['@fontsource-variable/albert-sans']);
  });

  it.each(['--fd-page', '--fd-surface', '--fd-surface-2'])(
    'draws the focus ring at 3:1 on %s',
    (background) => {
      expect(
        contrastRatio(token('--fd-focus'), token(background)),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(['backlog', 'ready', 'working', 'review', 'merged'])(
    'keeps the %s stage dot at 3:1 on the surface',
    (stage) => {
      expect(
        contrastRatio(token(`--fd-stage-${stage}`), token('--fd-surface')),
      ).toBeGreaterThanOrEqual(3);
    },
  );
});

describe('parseTokens', () => {
  const LONG = 10_000;

  it('reads each --fd- declaration with its name and its value', () => {
    expect(
      parseTokens(
        ':root { --fd-a: #fff; --fd-b-2 :\n  1px\n  solid; color: red; }',
      ),
    ).toEqual([
      { name: '--fd-a', value: '#fff' },
      { name: '--fd-b-2', value: '1px solid' },
    ]);
  });

  it.each([
    ['--fd-: 1;', []],
    ['--fd-a 1;', []],
    ['--fd-a:;', []],
    ['--fd-a: 1', []],
    ['--fd-a:  ;', [{ name: '--fd-a', value: '' }]],
    ['x--fd-a:1;', [{ name: '--fd-a', value: '1' }]],
    ['---fd-a:1;', [{ name: '--fd-a', value: '1' }]],
    ['--fd-a: --fd-b: 1;', [{ name: '--fd-a', value: '--fd-b: 1' }]],
    ['--fd-a --fd-b: 1;', [{ name: '--fd-b', value: '1' }]],
    ['--fd-a:1;--fd-b:2', [{ name: '--fd-a', value: '1' }]],
  ])('reads %j as %j', (css, tokens) => {
    expect(parseTokens(css)).toEqual(tokens);
  });

  it('reads nothing from long runs that a missing ; ends', () => {
    expect(parseTokens(`${'--fd-'.repeat(LONG)}x`)).toEqual([]);
    expect(parseTokens(`--fd-a:${' '.repeat(LONG)}x`)).toEqual([]);
    expect(parseTokens(`${'--fd-a:'.repeat(LONG)}x`)).toEqual([]);
    expect(parseTokens(`${'--fd-a '.repeat(LONG)};`)).toEqual([]);
  });

  it('reads the declaration after a long run that ends', () => {
    expect(parseTokens(`${'--fd-'.repeat(LONG)}x:1;`)).toEqual([
      { name: `${'--fd-'.repeat(LONG)}x`, value: '1' },
    ]);
  });
});
