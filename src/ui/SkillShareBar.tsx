import type { ReactElement } from 'react';
import type { SkillUsage } from '../skills/types.ts';
import { labelTextColor } from './colors.ts';
import { visuallyHidden } from './components/chart-math.ts';
import { formatTokens } from './format.ts';
import { skillShares, skillSharesLabel } from './skill-share.ts';
import './skills.css';

export const SKILL_SHARE_TITLE = 'Where the tokens of skill sessions go';

export interface SkillShareBarProps {
  skills: readonly SkillUsage[];
}

export function SkillShareBar({
  skills,
}: SkillShareBarProps): ReactElement | null {
  const shares = skillShares(skills);
  if (shares.length === 0) return null;
  const label = skillSharesLabel(shares);
  return (
    <div className="fd-skill-share">
      <div role="img" aria-label={label} className="fd-skill-share-bar">
        {shares.map(({ name, tokens, color, text, tip }) => (
          <span
            key={name}
            data-share-segment=""
            title={tip}
            className="fd-skill-share-segment"
            style={{
              flexGrow: tokens,
              background: color,
              color: labelTextColor(color),
            }}
          >
            {text}
          </span>
        ))}
      </div>
      <div style={visuallyHidden}>
        <table aria-label={SKILL_SHARE_TITLE}>
          <tbody>
            {shares.map(({ name, tokens, percent }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{`${formatTokens(tokens)} tokens`}</td>
                <td>{`${String(percent)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
