import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tokenValues } from './tokens.ts';
import { contrastRatio, labelTextColor } from '../colors.ts';
import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COLORS,
  PROJECT_COLORS,
  ORCHESTRATION_COLOR,
  UNASSIGNED_COLOR,
  categoryColor,
  projectColor,
  projectColors,
  roleColors,
} from './palette.ts';

const CATEGORY = [
  '#108178',
  '#c27a12',
  '#c54b30',
  '#3d8bd4',
  '#7c9a5a',
  '#8a6fb8',
  '#b5592b',
  '#2f8f9d',
];

const PROJECT = [
  '#894eef',
  '#cc440d',
  '#3c71cc',
  '#108178',
  '#ba5609',
  '#dc1c6c',
  '#4f800f',
  '#0379b9',
];

describe('categoryColor', () => {
  it('returns the category palette from index 0', () => {
    expect(CATEGORY.map((_, index) => categoryColor(index))).toEqual(CATEGORY);
  });

  it('starts again after the last colour', () => {
    expect(categoryColor(8)).toBe(CATEGORY[0]);
    expect(categoryColor(9)).toBe(CATEGORY[1]);
    expect(categoryColor(17)).toBe(CATEGORY[1]);
  });

  it('treats a negative or non-integer index as 0', () => {
    expect(categoryColor(-1)).toBe(CATEGORY[0]);
    expect(categoryColor(2.5)).toBe(CATEGORY[0]);
    expect(categoryColor(Number.NaN)).toBe(CATEGORY[0]);
    expect(categoryColor(Number.POSITIVE_INFINITY)).toBe(CATEGORY[0]);
  });
});

describe('projectColor', () => {
  it('returns the project palette from index 0', () => {
    expect(PROJECT.map((_, index) => projectColor(index))).toEqual(PROJECT);
  });

  it('starts again after the last colour', () => {
    expect(projectColor(8)).toBe(PROJECT[0]);
    expect(projectColor(15)).toBe(PROJECT[7]);
  });

  it('treats a negative or non-integer index as 0', () => {
    expect(projectColor(-3)).toBe(PROJECT[0]);
    expect(projectColor(0.1)).toBe(PROJECT[0]);
  });
});

describe('fixed colours', () => {
  it('has the orchestration and unassigned colours', () => {
    expect(ORCHESTRATION_COLOR).toBe('#617396');
    expect(UNASSIGNED_COLOR).toBe('#8a9894');
  });
});

describe('roleColors', () => {
  it('colours other roles by their position among them, skipping orchestration and unassigned', () => {
    const colors = roleColors([
      'Builder',
      'Orchestration',
      'Reviewer',
      'unassigned',
      'Shipper',
    ]);
    expect([...colors]).toEqual([
      ['Builder', CATEGORY[0]],
      ['Orchestration', ORCHESTRATION_COLOR],
      ['Reviewer', CATEGORY[1]],
      ['unassigned', UNASSIGNED_COLOR],
      ['Shipper', CATEGORY[2]],
    ]);
  });

  it('follows the given order, not the names', () => {
    expect(roleColors(['Zeta', 'Alpha']).get('Zeta')).toBe(CATEGORY[0]);
    expect(roleColors(['Alpha', 'Zeta']).get('Zeta')).toBe(CATEGORY[1]);
  });

  it('wraps around past eight roles', () => {
    const roles = Array.from({ length: 9 }, (_, index) => `role-${index}`);
    expect(roleColors(roles).get('role-8')).toBe(CATEGORY[0]);
  });

  it('keeps the first position of a repeated role', () => {
    const colors = roleColors(['Builder', 'Builder', 'Reviewer']);
    expect(colors.get('Builder')).toBe(CATEGORY[0]);
    expect(colors.get('Reviewer')).toBe(CATEGORY[1]);
  });

  it('returns an empty map for no role', () => {
    expect(roleColors([]).size).toBe(0);
  });
});

describe('projectColors', () => {
  it('colours projects by their position', () => {
    expect([...projectColors(['web', 'api', 'docs'])]).toEqual([
      ['web', PROJECT[0]],
      ['api', PROJECT[1]],
      ['docs', PROJECT[2]],
    ]);
  });

  it('follows the given order and keeps the first position of a repeated project', () => {
    const colors = projectColors(['api', 'web', 'api', 'docs']);
    expect(colors.get('api')).toBe(PROJECT[0]);
    expect(colors.get('docs')).toBe(PROJECT[2]);
  });

  it('wraps around past eight projects', () => {
    const projects = Array.from({ length: 10 }, (_, index) => `p${index}`);
    expect(projectColors(projects).get('p9')).toBe(PROJECT[1]);
  });
});

describe('text on palette colours', () => {
  it.each([...CATEGORY_COLORS, ORCHESTRATION_COLOR, UNASSIGNED_COLOR])(
    'labelTextColor on %s reaches 4.5:1',
    (color) => {
      expect(
        contrastRatio(labelTextColor(color), color),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});

function surface(file: string): string {
  const css = readFileSync(join(import.meta.dirname, file), 'utf8');
  return tokenValues(css).get('--fd-surface') ?? '';
}

function oklab(hex: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const SETS: Record<string, readonly string[]> = {
  'project colours': PROJECT_COLORS,
  'category, orchestration and unassigned colours': [
    ...CATEGORY_COLORS,
    ORCHESTRATION_COLOR,
    UNASSIGNED_COLOR,
  ],
};

describe('palette readability', () => {
  const surfaces = [surface('tokens.css'), surface('theme-dark.css')];

  it('reads both surfaces', () => {
    expect(surfaces).toEqual(['#ffffff', '#1f2d29']);
  });

  it.each([
    ...PROJECT_COLORS,
    ...CATEGORY_COLORS,
    ORCHESTRATION_COLOR,
    UNASSIGNED_COLOR,
  ])('%s reaches 3:1 on the surface of both themes', (color) => {
    for (const background of surfaces) {
      expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(Object.entries(SETS))(
    'keeps the %s apart by an OKLab distance of 0.04',
    (_name, colors) => {
      for (const [index, a] of colors.entries()) {
        for (const b of colors.slice(index + 1)) {
          const [la, aa, ba] = oklab(a);
          const [lb, ab, bb] = oklab(b);
          const distance = Math.hypot(la - lb, aa - ab, ba - bb);
          expect(distance, `${a} and ${b}`).toBeGreaterThanOrEqual(0.04);
        }
      }
    },
  );
});
