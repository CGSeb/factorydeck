import { describe, expect, it } from 'vitest';
import { CATEGORY_COLORS } from './design/palette.ts';
import {
  noSkillUsage,
  reviewUsage,
  someSkills,
  writeSpecUsage,
} from './skill-fixtures.ts';
import { skillShares, skillSharesLabel } from './skill-share.ts';

describe('skillShares', () => {
  it('has one segment per skill row in table order, without No skill', () => {
    const shares = skillShares(someSkills);
    expect(shares.map(({ name, percent }) => [name, percent])).toEqual([
      ['kit:write-spec', 80],
      ['kit:review', 20],
      ['deploy', 0],
    ]);
  });

  it('writes the text only from 8 %, and always the tooltip', () => {
    const shares = skillShares(someSkills);
    expect(shares.map(({ text }) => text)).toEqual([
      'kit:write-spec · 80%',
      'kit:review · 20%',
      '',
    ]);
    expect(shares.map(({ tip }) => tip)).toEqual([
      'kit:write-spec · 2.4M tokens · 80%',
      'kit:review · 610.0K tokens · 20%',
      'deploy · 4.0K tokens · 0%',
    ]);
  });

  it('shows the text of a share of exactly 8 %', () => {
    const shares = skillShares([
      { ...writeSpecUsage, tokens: 92 },
      { ...reviewUsage, tokens: 8 },
    ]);
    expect(shares.map(({ text }) => text)).toEqual([
      'kit:write-spec · 92%',
      'kit:review · 8%',
    ]);
  });

  it('colours each skill by its rank, cycling through 8 colours', () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      ...writeSpecUsage,
      skill: `skill-${String(index)}`,
      tokens: 1000 - index,
    }));
    const colors = skillShares(many).map(({ color }) => color);
    expect(colors.slice(0, 8)).toEqual([...CATEGORY_COLORS]);
    expect(colors[8]).toBe(CATEGORY_COLORS[0]);
    expect(colors[9]).toBe(CATEGORY_COLORS[1]);
  });

  it('has no segment when skill tokens total 0', () => {
    expect(skillShares([noSkillUsage])).toEqual([]);
    expect(
      skillShares([{ ...writeSpecUsage, tokens: 0 }, noSkillUsage]),
    ).toEqual([]);
  });

  it('names the bar with every share', () => {
    expect(skillSharesLabel(skillShares(someSkills))).toBe(
      'Tokens of skill sessions by skill: kit:write-spec 80%, kit:review 20%, deploy 0%',
    );
  });
});
