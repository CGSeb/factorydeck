import type { CSSProperties } from 'react';
import { THEME_TOKENS, stripInk } from '../design/strip-ink.ts';
import type { GroupMarker } from './DataTable.tsx';
import { STAGE_GROUP_COLORS } from './StageDot.tsx';

export function markerColor(marker: GroupMarker): string {
  return 'stage' in marker ? STAGE_GROUP_COLORS[marker.stage] : marker.color;
}

export function cellStyle(marker: GroupMarker): CSSProperties {
  const color = markerColor(marker);
  return {
    ['--fd-strip-color' as string]: color,
    ['--fd-strip-ink-light' as string]: stripInk(color, THEME_TOKENS.light),
    ['--fd-strip-ink-dark' as string]: stripInk(color, THEME_TOKENS.dark),
  };
}
