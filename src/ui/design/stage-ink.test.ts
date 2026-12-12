import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../colors.ts';
import { STAGE_GROUPS, STAGE_GROUP_COLORS } from '../components/StageDot.tsx';
import { STAGE_INK, fillOf, mixColor, stageInk } from './stage-ink.ts';
import { READABLE_CONTRAST, THEME_TOKENS, resolveColor } from './strip-ink.ts';

describe('stageInk', () => {
  it('takes white on a dark colour', () => {
    expect(stageInk('#2f66c8', new Map())).toBe('#ffffff');
  });

  it('takes the near-black ink on a light colour', () => {
    expect(stageInk('#e09b2d', new Map())).toBe(STAGE_INK);
  });

  it('resolves a token before choosing', () => {
    const tokens = new Map([['--fd-pale', '#b8c9c2']]);
    expect(stageInk('var(--fd-pale)', tokens)).toBe(STAGE_INK);
  });

  it('falls back to black when neither white nor the ink reaches 4.5:1', () => {
    expect(contrastRatio('#4f8f78', '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio('#4f8f78', STAGE_INK)).toBeLessThan(4.5);
    expect(stageInk('#4f8f78', new Map())).toBe('#000000');
  });

  it('keeps the page ink for a colour it cannot resolve', () => {
    expect(stageInk('var(--fd-missing)', new Map())).toBe('var(--fd-ink)');
  });

  it.each(['light', 'dark'] as const)(
    'reads at 4.5:1 on every stage colour of the %s theme',
    (theme) => {
      for (const group of STAGE_GROUPS) {
        const tokens = THEME_TOKENS[theme];
        const background = resolveColor(STAGE_GROUP_COLORS[group], tokens);
        expect(background).toBeDefined();
        const ink = stageInk(STAGE_GROUP_COLORS[group], tokens);
        expect(contrastRatio(background ?? '', ink)).toBeGreaterThanOrEqual(
          READABLE_CONTRAST,
        );
      }
    },
  );
});

describe('mixColor', () => {
  it('mixes two colours channel by channel in sRGB, like color-mix', () => {
    expect(mixColor('#000000', '#ffffff', 45)).toBe('#8c8c8c');
    expect(mixColor('#2f66c8', '#ffffff', 100)).toBe('#2f66c8');
    expect(mixColor('#2f66c8', '#1f2d29', 0)).toBe('#1f2d29');
    expect(mixColor('#ff0000', '#0000ff', 70)).toBe('#b3004d');
  });
});

describe('fillOf', () => {
  it('mixes the colour with the surface of the theme', () => {
    const tokens = new Map([
      ['--fd-surface', '#ffffff'],
      ['--fd-blue', '#2f66c8'],
    ]);
    expect(fillOf('var(--fd-blue)', tokens)).toBe('#2f66c8');
    expect(fillOf('var(--fd-blue)', tokens, 45)).toBe(
      mixColor('#2f66c8', '#ffffff', 45),
    );
  });

  it('gives nothing without a surface to mix with', () => {
    expect(fillOf('#2f66c8', new Map(), 45)).toBeUndefined();
    expect(stageInk('#2f66c8', new Map(), 45)).toBe('var(--fd-ink)');
  });

  it('chooses the ink on the mixed colour', () => {
    const tokens = new Map([['--fd-surface', '#ffffff']]);
    expect(stageInk('#2f66c8', tokens)).toBe('#ffffff');
    expect(stageInk('#2f66c8', tokens, 45)).toBe(STAGE_INK);
  });
});
