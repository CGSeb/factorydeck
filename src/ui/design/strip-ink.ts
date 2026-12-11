/// <reference types="vite/client" />
import { contrastRatio } from '../colors.ts';
import darkCss from './theme-dark.css?raw';
import lightCss from './tokens.css?raw';
import { tokenValues } from './tokens.ts';

export const INK = 'var(--fd-ink)';
export const READABLE_CONTRAST = 4.5;

const LIGHT = tokenValues(lightCss);
const DARK = new Map([...LIGHT, ...tokenValues(darkCss)]);

export const THEME_TOKENS: Record<
  'light' | 'dark',
  ReadonlyMap<string, string>
> = { light: LIGHT, dark: DARK };

const VARIABLE = /^var\(\s*(--[\w-]+)\s*\)$/;
const HEX = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

export function resolveColor(
  color: string,
  tokens: ReadonlyMap<string, string>,
  depth = 0,
): string | undefined {
  const value = color.trim();
  if (HEX.test(value)) {
    return value.length === 4
      ? `#${value.slice(1).replaceAll(/./g, (digit) => digit + digit)}`
      : value;
  }
  const name = VARIABLE.exec(value)?.[1];
  const next = name === undefined ? undefined : tokens.get(name);
  if (next === undefined || depth > 8) return undefined;
  return resolveColor(next, tokens, depth + 1);
}

export function stripInk(
  color: string,
  tokens: ReadonlyMap<string, string>,
): string {
  const resolved = resolveColor(color, tokens);
  const surface = resolveColor('var(--fd-surface)', tokens);
  if (resolved === undefined || surface === undefined) return INK;
  return contrastRatio(resolved, surface) >= READABLE_CONTRAST ? color : INK;
}
