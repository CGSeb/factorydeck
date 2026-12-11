import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const layout = readFileSync(join(import.meta.dirname, 'layout.css'), 'utf8');

describe('reload motion', () => {
  it('sweeps the reload line across the full width of the header card', () => {
    expect(layout).toMatch(
      /\.fd-reload-line-bar \{\s*position: absolute;\s*right: 0;\s*bottom: 0;\s*left: 0;/,
    );
    expect(layout).toContain(
      'animation: fd-reload-sweep 1.1s ease-in-out infinite;',
    );
  });

  it('shows the reload line still and full width under reduced motion', () => {
    expect(layout).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.fd-reload-line-bar \{\s*background: var\(--fd-info\);\s*animation: none;\s*\}\s*\}/,
    );
  });

  it('fades the veil in the swap duration, which is 0ms under reduced motion', () => {
    expect(layout).toMatch(
      /\.fd-reload-veil \{[^}]*transition: opacity var\(--fd-motion-swap\) var\(--fd-ease\);/,
    );
    expect(layout).toMatch(
      /\.fd-reload-veil\[aria-busy='true'\] \{\s*opacity: 0\.55;\s*\}/,
    );
  });
});
