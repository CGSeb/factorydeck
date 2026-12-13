import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { DataTable } from './components/DataTable.tsx';
import { useRowMotion } from './components/row-motion.ts';
import { formatDateTime } from './format.ts';
import { gitHostCell } from './git-host-view.ts';
import { useProject, withProject } from './project-param.ts';
import type { ProjectRow } from './project-removal.ts';
import {
  formatAddedDate,
  projectRowKey,
  projectSettingsPath,
} from './projects-view.ts';
import {
  ColumnHead,
  ColumnWidths,
  FIXED_COLUMNS_CLASS,
  fixedTableStyle,
  visibleColumns,
} from './components/table-columns.ts';
import { PROJECTS_TABLE } from './table-layouts.ts';
import './invitations.css';
import './projects.css';

function RemoveCell({
  project,
  onRemove,
  disabled,
}: {
  project: ProjectRow;
  onRemove: (project: ProjectRow) => void;
  disabled: boolean;
}): ReactElement {
  return (
    <td className="fd-projects-actions">
      <button
        type="button"
        className="fd-control fd-invitation-button"
        aria-label={`Remove ${project.name}`}
        disabled={disabled}
        onClick={() => {
          onRemove(project);
        }}
      >
        Remove
      </button>
    </td>
  );
}

export function ProjectsTable({
  projects,
  onRemove,
  locked = false,
}: {
  projects: readonly ProjectRow[];
  onRemove: ((project: ProjectRow) => void) | undefined;
  locked?: boolean;
}): ReactElement {
  const selected = useProject();
  return (
    <DataTable label="Projects">
      <table
        className={`fd-projects-table ${FIXED_COLUMNS_CLASS}`}
        style={fixedTableStyle(PROJECTS_TABLE)}
        aria-label="Projects"
      >
        <ColumnWidths
          columns={visibleColumns(PROJECTS_TABLE, onRemove !== undefined)}
        />
        <ColumnHead
          columns={visibleColumns(PROJECTS_TABLE, onRemove !== undefined)}
        />
        <tbody>
          {projects.map((project) => (
            <ProjectTableRow
              key={project.id}
              project={project}
              selected={selected}
              onRemove={onRemove}
              locked={locked}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

function ProjectTableRow({
  project,
  selected,
  onRemove,
  locked,
}: {
  project: ProjectRow;
  selected: string | undefined;
  onRemove: ((project: ProjectRow) => void) | undefined;
  locked: boolean;
}): ReactElement {
  const row = useRowMotion<HTMLTableRowElement>(projectRowKey(project.id));
  return (
    <tr ref={row}>
      <th scope="row">
        <Link
          className="fd-projects-link"
          to={withProject(projectSettingsPath(project.slug), selected)}
        >
          {project.name}
        </Link>
      </th>
      <td className="fd-projects-remote">{project.remote}</td>
      <td>{gitHostCell(project)}</td>
      <td className="fd-projects-slug">{project.slug}</td>
      <td>
        <time
          dateTime={project.createdAt}
          title={formatDateTime(project.createdAt)}
        >
          {formatAddedDate(project.createdAt)}
        </time>
      </td>
      {onRemove !== undefined && (
        <RemoveCell project={project} onRemove={onRemove} disabled={locked} />
      )}
    </tr>
  );
}
