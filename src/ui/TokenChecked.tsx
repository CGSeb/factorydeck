import type { ReactElement } from 'react';
import './projects.css';

export function TokenChecked({
  text,
  warning,
}: {
  text: string | undefined;
  warning: string | undefined;
}): ReactElement {
  const checked = text !== undefined && text !== '';
  return (
    <div className="fd-git-host-checked" role="status">
      {checked ? (
        <span key={text} className="fd-answer fd-project-settings-saved">
          {text}
        </span>
      ) : null}
      {checked && warning !== undefined ? (
        <p className="fd-tracker-warning fd-git-host-read-only">{warning}</p>
      ) : null}
    </div>
  );
}
