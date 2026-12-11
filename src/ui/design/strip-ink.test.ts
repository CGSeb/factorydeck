import { describe, expect, it } from 'vitest';
import { INK, THEME_TOKENS, resolveColor, stripInk } from './strip-ink.ts';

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

describe('stripInk', () => {
  it('keeps a colour that reaches 4.5:1 on the surface', () => {
    expect(stripInk('var(--fd-alias)', TOKENS)).toBe('var(--fd-alias)');
    expect(stripInk('#10211c', TOKENS)).toBe('#10211c');
  });

  it('falls back to ink for a pale colour or one it cannot read', () => {
    expect(stripInk('var(--fd-pale)', TOKENS)).toBe(INK);
    expect(stripInk('var(--fd-missing)', TOKENS)).toBe(INK);
  });

  it('judges each stage colour against the surface of its own theme', () => {
    expect(stripInk('var(--fd-stage-ready)', THEME_TOKENS.light)).toBe(INK);
    expect(stripInk('var(--fd-stage-ready)', THEME_TOKENS.dark)).toBe(
      'var(--fd-stage-ready)',
    );
    expect(stripInk('var(--fd-stage-merged)', THEME_TOKENS.light)).toBe(
      'var(--fd-stage-merged)',
    );
    expect(stripInk('var(--fd-stage-backlog)', THEME_TOKENS.dark)).toBe(INK);
  });
});
