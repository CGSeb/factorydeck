import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RISE_MS } from './DataTable.tsx';
import { FOLD_CLOSE_MS, FOLD_OPEN_MS } from './fold-motion.ts';

const css = readFileSync(join(import.meta.dirname, 'layout.css'), 'utf8');
const tokens = readFileSync(
  join(import.meta.dirname, '../design/tokens.css'),
  'utf8',
);

describe('table motion styles', () => {
  it('times the motions with the duration tokens', () => {
    expect(tokens).toContain(`--fd-motion-open: ${String(FOLD_OPEN_MS)}ms;`);
    expect(tokens).toContain(`--fd-motion-close: ${String(FOLD_CLOSE_MS)}ms;`);
    expect(tokens).toContain('--fd-motion-appear: 320ms;');
    expect(tokens).toContain('--fd-motion-stagger: 35ms;');
    expect(RISE_MS).toBe(320 + 8 * 35);
  });

  it('eases a group open and closed with the panel tokens', () => {
    expect(css).toContain(
      'animation: fd-fold-in var(--fd-motion-open) var(--fd-ease-panel) both;',
    );
    expect(css).toContain('animation: fd-fade-out 220ms ease-in forwards;');
    expect(css).toMatch(
      /@keyframes fd-fold-in \{\s*from \{\s*opacity: 0;\s*transform: translateY\(-8px\);/,
    );
    expect(css).toContain(
      'transition: transform var(--fd-motion-open) var(--fd-ease-panel);',
    );
    expect(css).toMatch(
      /\[aria-expanded='false'\] \.fd-table-group-chevron \{\s*transform: rotate\(-90deg\);\s*transition-duration: var\(--fd-motion-close\);\s*transition-timing-function: var\(--fd-ease\);/,
    );
  });

  it('washes a row from the info background to transparent in 1.6 s', () => {
    expect(css).toContain('animation: fd-wash 1.6s ease-out both;');
    expect(css).toMatch(
      /@keyframes fd-wash \{\s*from \{\s*background-color: var\(--fd-info-bg\);\s*\}\s*to \{\s*background-color: transparent;/,
    );
  });

  it('turns a hovered row to the raised surface in the press time', () => {
    expect(css).toContain(
      'transition: background-color var(--fd-motion-press) var(--fd-ease);',
    );
    expect(css).toMatch(
      /tbody tr:not\(\.fd-table-group\):hover \{\s*background-color: var\(--fd-surface-2\);/,
    );
  });

  it('stops folds and washes under reduced motion', () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.fd-table-group-rows\[data-fold\],\s*\.fd-table-scroll tr\.fd-row-wash \{\s*animation: none;/,
    );
  });
});
