import { describe, expect, it } from 'vitest';
import { resolveColor } from './strip-ink.ts';

const TOKENS = new Map([
  ['--fd-surface', '#ffffff'],
  ['--fd-dark', '#10211c'],
  ['--fd-pale', '#b8c9c2'],
  ['--fd-alias', 'var(--fd-dark)'],
  ['--fd-loop', 'var(--fd-loop)'],
]);

describe('resolveColor', () => {
  it('follows variables to their hex value', () => {
    expect(resolveColor('var(--fd-alias)', TOKENS)).toBe('#10211c');
    expect(resolveColor('#abc', TOKENS)).toBe('#aabbcc');
  });

  it('gives nothing for an unknown variable, a loop or another format', () => {
    expect(resolveColor('var(--fd-missing)', TOKENS)).toBeUndefined();
    expect(resolveColor('var(--fd-loop)', TOKENS)).toBeUndefined();
    expect(resolveColor('rgb(0, 0, 0)', TOKENS)).toBeUndefined();
    expect(resolveColor('', TOKENS)).toBeUndefined();
  });
});
