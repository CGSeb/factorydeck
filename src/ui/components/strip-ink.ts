import type { CSSProperties } from 'react';
import {
  DIMMED_MIX,
  FULL_MIX,
  HOVER_MIX,
  stageInk,
} from '../design/stage-ink.ts';
import { THEME_TOKENS } from '../design/strip-ink.ts';
import type { GroupMarker } from './DataTable.tsx';
import { STAGE_GROUP_COLORS } from './StageDot.tsx';

const FILLS = [
  ['ink', FULL_MIX],
  ['hover-ink', HOVER_MIX],
  ['dim-ink', DIMMED_MIX],
] as const;

export function markerColor(marker: GroupMarker): string {
  return 'stage' in marker ? STAGE_GROUP_COLORS[marker.stage] : marker.color;
}

export function fillStyle(color: string): CSSProperties {
  const style: Record<string, string> = { '--fd-fill': color };
  for (const theme of ['light', 'dark'] as const) {
    for (const [name, percent] of FILLS) {
      style[`--fd-fill-${name}-${theme}`] = stageInk(
        color,
        THEME_TOKENS[theme],
        percent,
      );
    }
  }
  return style;
}

export function cellStyle(marker: GroupMarker): CSSProperties {
  return fillStyle(markerColor(marker));
}
