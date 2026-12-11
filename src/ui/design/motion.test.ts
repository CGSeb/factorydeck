import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STAGGERED_ROWS, staggerStyle } from './motion.ts';
import { parseTokens, tokenValues } from './tokens.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const motion = readFileSync(join(import.meta.dirname, 'motion.css'), 'utf8');
const tokens = tokenValues(
  readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8'),
);
const REDUCED = '@media (prefers-reduced-motion: reduce)';

function blocks(media: string): string[] {
  return motion
    .split(media)
    .slice(1)
    .map((rest) => {
      let depth = 0;
      for (let index = rest.indexOf('{'); index < rest.length; index++) {
        if (rest[index] === '{') depth++;
        if (rest[index] === '}' && --depth === 0) return rest.slice(0, index);
      }
      return rest;
    });
}

function rule(selector: string): string {
  const start = motion.indexOf(`\n${selector} {`);
  return motion.slice(start, motion.indexOf('}', start));
}

describe('motion', () => {
  it('sets every duration token to 0ms and the press scale to 1 under reduced motion', () => {
    const durations = [...tokens]
      .filter(([, value]) => /^\d+ms$/.test(value))
      .map(([name]) => name);
    expect(durations).toEqual([
      '--fd-motion-press',
      '--fd-motion-state',
      '--fd-motion-open',
      '--fd-motion-close',
      '--fd-motion-appear',
      '--fd-motion-stagger',
      '--fd-motion-dialog-open',
      '--fd-motion-dialog-close',
      '--fd-motion-menu-open',
      '--fd-motion-menu-close',
      '--fd-motion-slide',
      '--fd-motion-swap',
    ]);
    const [overrides = ''] = blocks(REDUCED);
    expect(overrides).toContain(':root {');
    expect(
      Object.fromEntries(parseTokens(overrides).map((t) => [t.name, t.value])),
    ).toEqual({
      ...Object.fromEntries(durations.map((name) => [name, '0ms'])),
      '--fd-press-scale': '1',
    });
  });

  it('defines the rise, fade, grow and pulse utilities', () => {
    expect(rule('.fd-rise')).toContain(
      'animation: fd-rise var(--fd-motion-appear) var(--fd-ease-appear) both;',
    );
    expect(motion).toMatch(
      /@keyframes fd-rise \{\s*from \{\s*opacity: 0;\s*transform: translateY\(6px\);/,
    );
    expect(rule('.fd-fade')).toContain('animation: fd-fade');
    expect(rule('.fd-grow')).toContain(
      'animation: fd-grow var(--fd-motion-appear) var(--fd-ease-appear) both;',
    );
    expect(motion).toMatch(
      /@keyframes fd-grow \{\s*from \{\s*transform: scaleX\(0\);/,
    );
    expect(rule('.fd-pulse')).toContain(
      'animation: fd-pulse 2s ease-in-out infinite;',
    );
    expect(motion).toMatch(
      /@keyframes fd-pulse \{\s*0%,\s*100% \{\s*opacity: 1;\s*\}\s*50% \{\s*opacity: 0\.45;/,
    );
    expect(motion).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it('stops every utility under reduced motion', () => {
    const stopped = blocks(REDUCED).find((block) =>
      block.includes('animation: none;'),
    );
    for (const utility of [
      '.fd-rise',
      '.fd-fade',
      '.fd-answer',
      '.fd-grow',
      '.fd-pulse',
    ]) {
      expect(stopped).toContain(utility);
    }
  });

  it('staggers the first rows 35 ms apart and holds the rest at 280 ms', () => {
    expect(tokens.get('--fd-motion-stagger')).toBe('35ms');
    expect(STAGGERED_ROWS * 35).toBe(280);
    expect(staggerStyle(0)).toEqual({
      animationDelay: 'calc(0 * var(--fd-motion-stagger))',
    });
    expect(staggerStyle(3)).toEqual({
      animationDelay: 'calc(3 * var(--fd-motion-stagger))',
    });
    for (const index of [8, 9, 40, Number.POSITIVE_INFINITY]) {
      expect(staggerStyle(index)).toEqual({
        animationDelay: 'calc(8 * var(--fd-motion-stagger))',
      });
    }
    expect(staggerStyle(-2)).toEqual(staggerStyle(0));
    expect(staggerStyle(Number.NaN)).toEqual(staggerStyle(0));
  });

  it.each([
    ['src/ui/main.tsx', './design/motion.css'],
    ['.storybook/preview.ts', '../src/ui/design/motion.css'],
  ])('is imported once by %s', (file, path) => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    expect(source.split(`import '${path}';`)).toHaveLength(2);
  });
});
