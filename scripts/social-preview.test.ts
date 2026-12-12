import { describe, expect, it } from 'vitest';
import {
  SOCIAL_PREVIEW_MAX_BYTES,
  argumentsError,
  previewPage,
  sizeError,
} from './social-preview.ts';

describe('argumentsError', () => {
  it('accepts no argument', () => {
    expect(argumentsError([])).toBeNull();
  });

  it.each([[['--out', 'a.png']], [['--scale=2']], [['']]])(
    'refuses %o',
    (args) => {
      expect(argumentsError(args)).toMatch(
        /^pnpm social-preview takes no option/,
      );
    },
  );
});

describe('sizeError', () => {
  it('accepts a PNG of 1 MB or less', () => {
    expect(sizeError(0)).toBeNull();
    expect(sizeError(SOCIAL_PREVIEW_MAX_BYTES)).toBeNull();
  });

  it('refuses a PNG over 1 MB', () => {
    expect(sizeError(SOCIAL_PREVIEW_MAX_BYTES + 1)).toBe(
      `docs/assets/social-preview.png is ${String(SOCIAL_PREVIEW_MAX_BYTES + 1)} bytes, over the 1 MB GitHub accepts for a social preview: simplify docs/assets/social-preview.svg.`,
    );
  });
});

describe('previewPage', () => {
  it('puts the SVG at the top left corner of an empty page', () => {
    expect(previewPage('<svg/>')).toBe(
      '<!doctype html><html><body style="margin:0"><svg/></body></html>',
    );
  });
});
