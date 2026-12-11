import { type ReactElement, useId } from 'react';
import './work.css';

export interface RoleLegendItem {
  role: string;
  color: string;
}

export interface RoleLegendProps {
  title: string;
  roles: readonly RoleLegendItem[];
}

export function RoleLegend({
  title,
  roles,
}: RoleLegendProps): ReactElement | null {
  const titleId = useId();
  if (roles.length === 0) return null;
  return (
    <div className="fd-role-legend">
      <span id={titleId} className="fd-role-legend-title">
        {title}
      </span>
      <ul className="fd-role-legend-list" aria-labelledby={titleId}>
        {roles.map(({ role, color }) => (
          <li key={role} className="fd-role-legend-item">
            <span
              aria-hidden="true"
              className="fd-role-legend-dot"
              style={{ background: color }}
            />
            {role}
          </li>
        ))}
      </ul>
    </div>
  );
}
