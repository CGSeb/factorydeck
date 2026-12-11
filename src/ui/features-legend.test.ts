import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../features/types.ts';
import { ORCHESTRATION_COLOR } from './design/palette.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { legendRoles, rowRoleColors } from './features-list.ts';

function at(number: number): FeatureRow {
  const row = boardFeatures.find((candidate) => candidate.number === number);
  if (row === undefined) throw new Error(`No row #${String(number)}`);
  return row;
}

describe('legendRoles', () => {
  function share(role: string, tokens: number, row: FeatureRow) {
    return { role, tokens, tokenCounts: row.tokenCounts, costUsd: null };
  }

  it('lists the roles of the split by tokens, orchestration last', () => {
    const first = at(52);
    const second = at(48);
    const roles = legendRoles([
      {
        ...first,
        roles: [
          share('reviewer', 10, first),
          share('Orchestration', 50, first),
        ],
      },
      { ...second, roles: [share('builder', 30, second)] },
      { ...at(48), reference: '999', roles: [] },
    ]);
    expect(roles.map(({ role }) => role)).toEqual([
      'builder',
      'reviewer',
      'Orchestration',
    ]);
    expect(roles[2]?.color).toBe(ORCHESTRATION_COLOR);
    expect(roles[0]?.color).not.toBe(roles[1]?.color);
  });

  it('is empty when no issue has a role', () => {
    expect(legendRoles([{ ...at(52), roles: [] }])).toEqual([]);
    expect(legendRoles([])).toEqual([]);
  });

  it('gives each role the colour of its bar segments', () => {
    const row = {
      ...at(52),
      roles: [share('spec', 5, at(52)), share('builder', 9, at(52))],
    };
    const colors = rowRoleColors([row]);
    expect(legendRoles([row])).toEqual([
      { role: 'builder', color: colors.get('builder') },
      { role: 'spec', color: colors.get('spec') },
    ]);
  });
});
