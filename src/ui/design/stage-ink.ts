import { BLACK, WHITE, contrastRatio } from '../colors.ts';
import { READABLE_CONTRAST, resolveColor } from './strip-ink.ts';

export const STAGE_INK = '#10211c';

export const FULL_MIX = 100;
export const HOVER_MIX = 70;
export const DIMMED_MIX = 45;

function channels(hex: string): number[] {
  return [1, 3, 5].map((start) =>
    Number.parseInt(hex.slice(start, start + 2), 16),
  );
}

export function mixColor(color: string, base: string, percent: number): string {
  const weight = percent / 100;
  const baseChannels = channels(base);
  return `#${channels(color)
    .map((value, index) =>
      Math.round(value * weight + (baseChannels[index] ?? 0) * (1 - weight))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export function inkOn(background: string): string {
  const [best = WHITE] = [WHITE, STAGE_INK].sort(
    (left, right) =>
      contrastRatio(background, right) - contrastRatio(background, left),
  );
  if (contrastRatio(background, best) >= READABLE_CONTRAST) return best;
  return contrastRatio(background, BLACK) > contrastRatio(background, best)
    ? BLACK
    : best;
}

export function fillOf(
  color: string,
  tokens: ReadonlyMap<string, string>,
  percent: number = FULL_MIX,
): string | undefined {
  const resolved = resolveColor(color, tokens);
  if (resolved === undefined || percent >= FULL_MIX) return resolved;
  const surface = resolveColor('var(--fd-surface)', tokens);
  return surface === undefined
    ? undefined
    : mixColor(resolved, surface, percent);
}

export function stageInk(
  color: string,
  tokens: ReadonlyMap<string, string>,
  percent: number = FULL_MIX,
): string {
  const background = fillOf(color, tokens, percent);
  return background === undefined ? 'var(--fd-ink)' : inkOn(background);
}
