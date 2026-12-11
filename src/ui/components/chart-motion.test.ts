import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hoverAndResize, labelKeys, resizing } from './chart-motion.ts';

const charts = readFileSync(join(import.meta.dirname, 'charts.css'), 'utf8');

describe('chart motion', () => {
  it('keeps the key of every other row when a row is added or removed', () => {
    expect(labelKeys(['A', 'B', 'C'])).toEqual(['A', 'B', 'C']);
    expect(labelKeys(['A', 'C'])).toEqual(['A', 'C']);
  });

  it('ranks a label seen twice', () => {
    expect(labelKeys(['A', 'A', 'B', 'A'])).toEqual(['A', 'A #2', 'B', 'A #3']);
  });

  it('never gives a ranked label the key of a literal label', () => {
    expect(labelKeys(['A', 'A', 'A #2'])).toEqual(['A', 'A #2', 'A #2 #2']);
    expect(labelKeys(['A #2', 'A', 'A'])).toEqual(['A #2', 'A', 'A #3']);
  });

  it('eases a size in the appear duration and curve', () => {
    expect(resizing('width')).toBe(
      'width var(--fd-motion-appear) var(--fd-ease-appear)',
    );
    expect(hoverAndResize('height')).toBe(
      'opacity var(--fd-motion-press) var(--fd-ease), height var(--fd-motion-appear) var(--fd-ease-appear)',
    );
  });

  it('grows column bars upward from their base with the grow duration and curve', () => {
    expect(charts).toMatch(
      /\.fd-grow-up \{\s*transform-origin: center bottom;\s*animation: fd-grow-up var\(--fd-motion-appear\) var\(--fd-ease-appear\) both;/,
    );
    expect(charts).toMatch(
      /@keyframes fd-grow-up \{\s*from \{\s*transform: scaleY\(0\);/,
    );
  });

  it('stops column bars growing under reduced motion', () => {
    expect(charts).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.fd-grow-up \{\s*animation: none;/,
    );
  });
});
