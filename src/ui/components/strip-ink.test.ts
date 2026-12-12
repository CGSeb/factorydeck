import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUG_GROUP_MARKERS } from '../bugs-view.ts';
import { contrastRatio } from '../colors.ts';
import {
  DIMMED_MIX,
  FULL_MIX,
  HOVER_MIX,
  fillOf,
  stageInk,
} from '../design/stage-ink.ts';
import {
  READABLE_CONTRAST,
  THEME_TOKENS,
  resolveColor,
} from '../design/strip-ink.ts';
import { JOB_GROUP_MARKERS } from '../jobs-view.ts';
import { SESSION_STATE_BADGES } from './SessionStateBadge.tsx';
import { STAGE_GROUP_COLORS } from './StageDot.tsx';
import { cellStyle, fillStyle, markerColor } from './strip-ink.ts';

const THEMES = ['light', 'dark'] as const;

const MARKER_COLORS = [
  ...new Set([
    ...Object.values(STAGE_GROUP_COLORS),
    ...Object.values(BUG_GROUP_MARKERS).map(markerColor),
    ...Object.values(JOB_GROUP_MARKERS).map(markerColor),
    ...Object.values(SESSION_STATE_BADGES).map(({ dot }) => dot),
  ]),
];

const PAIRS = THEMES.flatMap((theme) =>
  MARKER_COLORS.flatMap((color) =>
    [FULL_MIX, HOVER_MIX, DIMMED_MIX].map((percent) => ({
      theme,
      color,
      percent,
    })),
  ),
);

function css(file: string): string {
  return readFileSync(join(import.meta.dirname, file), 'utf8');
}

describe('fillStyle', () => {
  it('names the colour and the ink of each fill in both themes', () => {
    expect(fillStyle('var(--fd-stage-merged)')).toEqual({
      '--fd-fill': 'var(--fd-stage-merged)',
      '--fd-fill-ink-light': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.light,
      ),
      '--fd-fill-hover-ink-light': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.light,
        HOVER_MIX,
      ),
      '--fd-fill-dim-ink-light': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.light,
        DIMMED_MIX,
      ),
      '--fd-fill-ink-dark': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.dark,
      ),
      '--fd-fill-hover-ink-dark': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.dark,
        HOVER_MIX,
      ),
      '--fd-fill-dim-ink-dark': stageInk(
        'var(--fd-stage-merged)',
        THEME_TOKENS.dark,
        DIMMED_MIX,
      ),
    });
  });

  it('takes the stage colour of a stage marker and the colour of a colour marker', () => {
    expect(cellStyle({ stage: 'working' })).toEqual(
      fillStyle('var(--fd-stage-working)'),
    );
    expect(cellStyle({ color: 'var(--fd-muted)' })).toEqual(
      fillStyle('var(--fd-muted)'),
    );
  });

  it('keeps the page ink for a colour it cannot resolve', () => {
    expect(fillStyle('var(--fd-missing)')).toMatchObject({
      '--fd-fill-dim-ink-dark': 'var(--fd-ink)',
    });
  });
});

describe('strip fills', () => {
  it('covers every marker colour of the four pages and the overview', () => {
    expect(MARKER_COLORS).toEqual(
      expect.arrayContaining([
        'var(--fd-stage-backlog)',
        'var(--fd-stage-ready)',
        'var(--fd-stage-working)',
        'var(--fd-stage-review)',
        'var(--fd-stage-merged)',
        'var(--fd-muted)',
      ]),
    );
  });

  it.each(PAIRS)(
    'reads at 4.5:1 on $color at $percent % in the $theme theme',
    ({ theme, color, percent }) => {
      const tokens = THEME_TOKENS[theme];
      const fill = fillOf(color, tokens, percent);
      expect(fill).toBeDefined();
      expect(
        contrastRatio(fill ?? '', stageInk(color, tokens, percent)),
      ).toBeGreaterThanOrEqual(READABLE_CONTRAST);
    },
  );

  it.each(THEMES)(
    'draws the ring in an ink at 3:1 on the surface in the %s theme',
    (theme) => {
      const tokens = THEME_TOKENS[theme];
      const ink = resolveColor('var(--fd-ink)', tokens);
      const surface = resolveColor('var(--fd-surface)', tokens);
      expect(contrastRatio(ink ?? '', surface ?? '')).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(['stage-picker.css', 'controls.css'])(
    'mixes the fills in %s at the percentages the inks are computed for',
    (file) => {
      const source = css(file);
      for (const percent of [HOVER_MIX, DIMMED_MIX]) {
        expect(source).toContain(
          `color-mix(in srgb, var(--fd-fill) ${percent}%, var(--fd-surface))`,
        );
      }
    },
  );
});
