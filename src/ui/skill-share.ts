import type { SkillUsage } from '../skills/types.ts';
import { categoryColor } from './design/palette.ts';
import { formatTokens } from './format.ts';
import { sortedSkills, tokenTotal } from './skill-view.ts';

export const SHARE_TEXT_MIN = 0.08;

export interface SkillShare {
  name: string;
  tokens: number;
  percent: number;
  color: string;
  text: string;
  tip: string;
}

export function skillColor(rank: number): string {
  return categoryColor(rank);
}

export function skillShares(skills: readonly SkillUsage[]): SkillShare[] {
  const named = sortedSkills(skills).filter(
    (row): row is SkillUsage & { skill: string } => row.skill !== null,
  );
  const total = tokenTotal(named);
  if (total <= 0) return [];
  return named.map((row, rank) => {
    const share = row.tokens / total;
    const percent = `${String(Math.round(share * 100))}%`;
    return {
      name: row.skill,
      tokens: row.tokens,
      percent: Math.round(share * 100),
      color: skillColor(rank),
      text: share >= SHARE_TEXT_MIN ? `${row.skill} · ${percent}` : '',
      tip: `${row.skill} · ${formatTokens(row.tokens)} tokens · ${percent}`,
    };
  });
}

export function skillSharesLabel(shares: readonly SkillShare[]): string {
  return `Tokens of skill sessions by skill: ${shares
    .map(({ name, percent }) => `${name} ${String(percent)}%`)
    .join(', ')}`;
}
