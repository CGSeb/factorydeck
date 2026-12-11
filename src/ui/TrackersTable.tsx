import type { ReactElement } from 'react';
import { DataTable } from './components/DataTable.tsx';
import { accentPillStyle, pillStyle } from './components/label-styles.ts';
import { useRowMotion } from './components/row-motion.ts';
import { formatDateTime } from './format.ts';
import { formatAddedDate } from './projects-view.ts';
import type { TrackerConnection } from './trackers-api.ts';
import {
  EDIT,
  REMOVE,
  TRACKERS_TITLE,
  editTitle,
  keyOwnerText,
  keySetByName,
  kindLabel,
  siteText,
  trackerRowKey,
} from './trackers-view.ts';
import './invitations.css';
import './projects.css';

export interface RowActions {
  onEdit: ((connection: TrackerConnection) => void) | undefined;
  onRemove: ((connection: TrackerConnection) => void) | undefined;
}

const jiraPill = pillStyle('info');

function KeyCell({
  connection,
}: {
  connection: TrackerConnection;
}): ReactElement {
  const at = connection.tokenSetAt;
  return (
    <td className="fd-tracker-key">
      {keyOwnerText(connection)} set on{' '}
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAddedDate(at)}
      </time>{' '}
      by {keySetByName(connection)}
    </td>
  );
}

function ActionButton({
  label,
  name,
  onClick,
}: {
  label: string;
  name: string;
  onClick: (() => void) | undefined;
}): ReactElement | undefined {
  if (onClick === undefined) return undefined;
  return (
    <button
      type="button"
      className="fd-control fd-invitation-button"
      aria-label={label === EDIT ? editTitle(name) : `${label} ${name}`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function ActionsCell({
  connection,
  actions: { onEdit, onRemove },
}: {
  connection: TrackerConnection;
  actions: RowActions;
}): ReactElement {
  return (
    <td className="fd-projects-actions">
      <span className="fd-invitation-buttons">
        <ActionButton
          label={EDIT}
          name={connection.name}
          onClick={onEdit && (() => onEdit(connection))}
        />
        <ActionButton
          label={REMOVE}
          name={connection.name}
          onClick={onRemove && (() => onRemove(connection))}
        />
      </span>
    </td>
  );
}

export function TrackersTable({
  connections,
  actions,
}: {
  connections: readonly TrackerConnection[];
  actions: RowActions;
}): ReactElement {
  const withActions =
    actions.onEdit !== undefined || actions.onRemove !== undefined;
  return (
    <DataTable label={TRACKERS_TITLE}>
      <table className="fd-projects-table" aria-label={TRACKERS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Kind</th>
            <th scope="col">Site</th>
            <th scope="col">Default team or project</th>
            <th scope="col">Key</th>
            {withActions && (
              <th scope="col">
                <span className="fd-visually-hidden">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => (
            <TrackerRow
              key={connection.id}
              connection={connection}
              actions={actions}
              withActions={withActions}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

function TrackerRow({
  connection,
  actions,
  withActions,
}: {
  connection: TrackerConnection;
  actions: RowActions;
  withActions: boolean;
}): ReactElement {
  const row = useRowMotion<HTMLTableRowElement>(trackerRowKey(connection.id));
  return (
    <tr ref={row}>
      <th scope="row">{connection.name}</th>
      <td>
        <span
          className="fd-tracker-kind"
          style={connection.kind === 'jira' ? jiraPill : accentPillStyle}
        >
          {kindLabel(connection.kind)}
        </span>
      </td>
      <td>{siteText(connection)}</td>
      <td>{connection.defaultScope}</td>
      <KeyCell connection={connection} />
      {withActions && <ActionsCell connection={connection} actions={actions} />}
    </tr>
  );
}
