import type { ReactElement } from 'react';
import { DataTable } from './components/DataTable.tsx';
import { formatAgo, formatDateTime } from './format.ts';
import type { RunnerTokenItem } from './runner-tokens-api.ts';
import { EditProjectsButton } from './EditProjectsButton.tsx';
import { PROJECTS_LABEL, projectsText } from './runner-projects-view.ts';
import { NEVER, REVOKE, TOKENS_TITLE } from './runner-tokens-view.ts';
import './invitations.css';
import './runners.css';

export type EditToken = (
  token: RunnerTokenItem,
  index: number,
  opener: HTMLElement,
) => void;

function TimeCell({ at, now }: { at: string | null; now: Date }): ReactElement {
  if (at === null) return <td>{NEVER}</td>;
  return (
    <td>
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAgo(at, now)}
      </time>
    </td>
  );
}

function TokenRow({
  token,
  index,
  now,
  onRevoke,
  onEdit,
}: {
  token: RunnerTokenItem;
  index: number;
  now: Date;
  onRevoke: (token: RunnerTokenItem) => void;
  onEdit: EditToken;
}): ReactElement {
  return (
    <tr>
      <th scope="row">{token.name}</th>
      <td className="fd-runner-projects">{projectsText(token.projects)}</td>
      <td>{token.createdBy.name}</td>
      <TimeCell at={token.createdAt} now={now} />
      <TimeCell at={token.lastUsedAt} now={now} />
      <td className="fd-num">{String(token.runners)}</td>
      <td className="fd-invitation-actions">
        <span className="fd-invitation-buttons">
          <EditProjectsButton
            name={token.name}
            onEdit={(opener) => {
              onEdit(token, index, opener);
            }}
          />
          <button
            type="button"
            className="fd-control fd-invitation-button"
            data-removal="true"
            aria-label={`${REVOKE} ${token.name}`}
            onClick={() => {
              onRevoke(token);
            }}
          >
            {REVOKE}
          </button>
        </span>
      </td>
    </tr>
  );
}

export function TokensTable({
  tokens,
  now,
  onRevoke,
  onEdit,
}: {
  tokens: readonly RunnerTokenItem[];
  now: Date;
  onRevoke: (token: RunnerTokenItem) => void;
  onEdit: EditToken;
}): ReactElement {
  return (
    <DataTable label={TOKENS_TITLE}>
      <table className="fd-runners-table" aria-label={TOKENS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">{PROJECTS_LABEL}</th>
            <th scope="col">Created by</th>
            <th scope="col">Created</th>
            <th scope="col">Last used</th>
            <th scope="col" className="fd-num">
              Runners online
            </th>
            <th scope="col">
              <span className="fd-visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token, index) => (
            <TokenRow
              key={token.id}
              token={token}
              index={index}
              now={now}
              onRevoke={onRevoke}
              onEdit={onEdit}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}
