import { type ReactElement, useRef } from 'react';
import { Route } from 'react-router';
import { CliGuideFold, useCliGuide } from './CliGuideFold.tsx';
import { DataTable } from './components/DataTable.tsx';
import { Dialog } from './components/Dialog.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import {
  RowMotionContext,
  useLeavingHold,
  useRowMotion,
  useRowMotionStore,
} from './components/row-motion.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { TableCardSkeleton, headerSummary } from './PageSkeletons.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type {
  CliConnectionItem,
  CliConnectionsView,
  DisconnectCliConnection,
  LoadCliConnections,
} from './cli-connections-api.ts';
import {
  CLI_CONNECTIONS_TITLE,
  DISCONNECT,
  DISCONNECTING,
  DISCONNECT_TEXT,
  cliRowKey,
  disconnectTitle,
  machinesSummary,
} from './cli-connections-view.ts';
import { formatAgo, formatDateTime } from './format.ts';
import { type WriteClipboard, writeClipboard } from './frictions-api.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { formatAddedDate } from './projects-view.ts';
import {
  rowIndex,
  useConnections,
  useDisconnect,
  useRowFocus,
} from './cli-connections-state.ts';
import { useNow } from './use-now.ts';
import { Answer } from './components/Answer.tsx';
import {
  ColumnHead,
  ColumnWidths,
  FIXED_COLUMNS_CLASS,
  fixedTableStyle,
} from './components/table-columns.ts';
import { CLI_TABLE } from './table-layouts.ts';
import './invitations.css';
import './cli-connections.css';

export interface CliConnectionsPageProps {
  loadCliConnections: LoadCliConnections;
  disconnectCliConnection: DisconnectCliConnection;
  origin?: string | undefined;
  copy?: WriteClipboard | undefined;
  now?: Date | undefined;
}

const CLI_SKELETON = <TableCardSkeleton layout={CLI_TABLE} />;

function ConnectionRow({
  connection,
  now,
  onDisconnect,
}: {
  connection: CliConnectionItem;
  now: Date;
  onDisconnect: (connection: CliConnectionItem) => void;
}): ReactElement {
  const row = useRowMotion<HTMLTableRowElement>(cliRowKey(connection.id));
  return (
    <tr ref={row}>
      <th scope="row">{connection.machine}</th>
      <td>
        <time
          dateTime={connection.createdAt}
          title={formatDateTime(connection.createdAt)}
        >
          {formatAddedDate(connection.createdAt)}
        </time>
      </td>
      <td>
        <time
          dateTime={connection.lastUsedAt}
          title={formatDateTime(connection.lastUsedAt)}
        >
          {formatAgo(connection.lastUsedAt, now)}
        </time>
      </td>
      <td className="fd-invitation-actions">
        <button
          type="button"
          className="fd-control fd-invitation-button"
          aria-label={`${DISCONNECT} ${connection.machine}`}
          onClick={() => {
            onDisconnect(connection);
          }}
        >
          {DISCONNECT}
        </button>
      </td>
    </tr>
  );
}

function ConnectionsTable({
  connections,
  now,
  onDisconnect,
}: {
  connections: readonly CliConnectionItem[];
  now: Date;
  onDisconnect: (connection: CliConnectionItem) => void;
}): ReactElement {
  return (
    <DataTable label={CLI_CONNECTIONS_TITLE}>
      <table
        className={`fd-cli-connections-table ${FIXED_COLUMNS_CLASS}`}
        style={fixedTableStyle(CLI_TABLE)}
        aria-label={CLI_CONNECTIONS_TITLE}
      >
        <ColumnWidths columns={CLI_TABLE.columns} />
        <ColumnHead columns={CLI_TABLE.columns} />
        <tbody>
          {connections.map((connection) => (
            <ConnectionRow
              key={connection.id}
              connection={connection}
              now={now}
              onDisconnect={onDisconnect}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

function stayOpen(): void {}

function DisconnectDialog({
  machine,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  machine: string;
  busy: boolean;
  error: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={disconnectTitle(machine)}
      text={DISCONNECT_TEXT}
      cancelLabel="Cancel"
      onCancel={busy ? stayOpen : onCancel}
      danger={{
        label: DISCONNECT,
        waitingLabel: DISCONNECTING,
        waiting: busy,
        onClick: onConfirm,
        disabled: busy,
      }}
    >
      {error === undefined ? undefined : (
        <Answer className="fd-dialog-message" text={error} />
      )}
    </Dialog>
  );
}

function ConnectionsContent({
  view,
  origin,
  copy,
  now,
  onDisconnect,
}: {
  view: CliConnectionsView | undefined;
  origin: string;
  copy: WriteClipboard;
  now: Date;
  onDisconnect: (connection: CliConnectionItem) => void;
}): ReactElement {
  const connections = view?.status === 'ok' ? view.connections : undefined;
  const holding = useLeavingHold(
    (connections ?? []).map(({ id }) => cliRowKey(id)),
  );
  const empty = connections?.length === 0 && !holding;
  const guide = useCliGuide(empty);
  if (view === undefined) return CLI_SKELETON;
  if (connections === undefined) {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  return (
    <div className={empty ? 'fd-cli-empty fd-fade' : 'fd-card'}>
      {!empty && (
        <ConnectionsTable
          connections={connections}
          now={now}
          onDisconnect={onDisconnect}
        />
      )}
      <CliGuideFold guide={guide} empty={empty} origin={origin} copy={copy} />
    </div>
  );
}

export function CliConnectionsPage({
  loadCliConnections,
  disconnectCliConnection,
  origin = window.location.origin,
  copy = writeClipboard,
  now: fixedNow,
}: CliConnectionsPageProps): ReactElement {
  const now = useNow(fixedNow);
  const page = useRef<HTMLDivElement>(null);
  const focusRow = useRowFocus(page);
  const motion = useRowMotionStore();
  const { view, removed } = useConnections(loadCliConnections, motion);
  const { confirming, ask, cancel, confirm } = useDisconnect(
    disconnectCliConnection,
    ({ id }) => {
      focusRow(rowIndex(view, id));
      removed(id);
    },
  );
  return (
    <RowMotionContext value={motion}>
      <div ref={page} className="fd-cli-connections-page" tabIndex={-1}>
        <PageHeader
          title={CLI_CONNECTIONS_TITLE}
          {...headerSummary(
            view === undefined,
            view?.status === 'ok'
              ? machinesSummary(view.connections.length)
              : undefined,
          )}
        />
        <SkeletonSwap ready={view !== undefined} skeleton={CLI_SKELETON}>
          <ConnectionsContent
            view={view}
            origin={origin}
            copy={copy}
            now={now}
            onDisconnect={ask}
          />
        </SkeletonSwap>
        {confirming !== undefined && (
          <DisconnectDialog
            machine={confirming.connection.machine}
            busy={confirming.busy}
            error={confirming.error}
            onCancel={cancel}
            onConfirm={confirm}
          />
        )}
      </div>
    </RowMotionContext>
  );
}

export interface CliConnectionsSources {
  loadCliConnections?: LoadCliConnections | undefined;
  disconnectCliConnection?: DisconnectCliConnection | undefined;
}

export function cliConnectionsRoute({
  loadCliConnections,
  disconnectCliConnection,
}: CliConnectionsSources): ReactElement | undefined {
  if (
    loadCliConnections === undefined ||
    disconnectCliConnection === undefined
  ) {
    return undefined;
  }
  return (
    <Route
      path="account/cli"
      element={
        <CliConnectionsPage
          loadCliConnections={loadCliConnections}
          disconnectCliConnection={disconnectCliConnection}
        />
      }
    />
  );
}
