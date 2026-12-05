import type { ReactElement } from 'react';
import { EDIT_PROJECTS, editProjectsLabel } from './runner-projects-view.ts';
import './invitations.css';

export function EditProjectsButton({
  name,
  onEdit,
}: {
  name: string;
  onEdit: (opener: HTMLElement) => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="fd-control fd-invitation-button"
      aria-label={editProjectsLabel(name)}
      onClick={(event) => {
        onEdit(event.currentTarget);
      }}
    >
      {EDIT_PROJECTS}
    </button>
  );
}
