import { BLACK, WHITE, contrastRatio } from '../colors.ts';
import { READABLE_CONTRAST, resolveColor } from './strip-ink.ts';

export const STAGE_INK = '#10211c';

export function stageInk(
  color: string,
  tokens: ReadonlyMap<string, string>,
): string {
  const background = resolveColor(color, tokens);
  if (background === undefined) return 'var(--fd-ink)';
  const [best = WHITE] = [WHITE, STAGE_INK].sort(
    (left, right) =>
      contrastRatio(background, right) - contrastRatio(background, left),
  );
  if (contrastRatio(background, best) >= READABLE_CONTRAST) return best;
  return contrastRatio(background, BLACK) > contrastRatio(background, best)
    ? BLACK
    : best;
}
