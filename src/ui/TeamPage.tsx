import { type ReactElement, type RefObject, useMemo } from 'react';
import { Route } from 'react-router';
import type { ChangeActive } from './account-status-api.ts';
import type { TeamAccountRow } from '../team/types.ts';
import { PageHeader } from './components/PageHeader.tsx';
import {
  RowMotionContext,
  useRowMotionStore,
} from './components/row-motion.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { TableCardSkeleton, headerSummary } from './PageSkeletons.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { type WriteClipboard, writeClipboard } from './frictions-api.ts';
import type { InvitationActions } from './invitations-api.ts';
import { InviteDialog } from './InviteDialog.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { CreateResetLink } from './reset-api.ts';
import { useTeamResetRows } from './ResetLinkPanel.tsx';
import type { ChangeRole } from './role-change-api.ts';
import type { LoadTeam, TeamView } from './team-api.ts';
import type { TeamCliActions } from './team-cli-api.ts';
import { useCliConnections } from './team-cli-actions.ts';
import { type RowMessage, useTeamChanges } from './team-changes.ts';
import { rowActionsOf } from './team-row-actions.ts';
import { REFUSED_MESSAGE, teamSummary } from './team-view.ts';
import {
  type TeamAction,
  type TeamActionsFor,
  type TeamTableProps,
  TeamTable,
} from './TeamTable.tsx';
import { PendingInvitations } from './PendingInvitations.tsx';
import {
  type InvitationControls,
  movingInvitations,
  useInvitations,
} from './use-invitations.ts';
import { useStatusActions } from './team-status-actions.ts';
import { useNow } from './use-now.ts';
import { TEAM_TABLE } from './table-layouts.ts';
import './team.css';

export interface TeamSources {
  loadTeam?: LoadTeam | undefined;
  changeRole?: ChangeRole | undefined;
  changeActive?: ChangeActive | undefined;
  cliActions?: TeamCliActions | undefined;
}

export interface TeamPageProps {
  loadTeam: LoadTeam;
  actionsFor?: TeamActionsFor | undefined;
  changeRole?: ChangeRole | undefined;
  changeActive?: ChangeActive | undefined;
  createResetLink?: CreateResetLink | undefined;
  cliActions?: TeamCliActions | undefined;
  now?: Date | undefined;
  invitationActions?: InvitationActions | undefined;
  origin?: string | undefined;
  copy?: WriteClipboard | undefined;
  copiedMs?: number | undefined;
}

export const INVITE = 'Invite';

const TEAM_SKELETON = <TableCardSkeleton layout={TEAM_TABLE} />;

interface TeamContentProps {
  view: TeamView | undefined;
  now: Date;
  actionsFor: TeamActionsFor | undefined;
  busy: ReadonlySet<number>;
  message: RowMessage | undefined;
  below: NonNullable<TeamTableProps['below']>;
}

function TeamContent(props: TeamContentProps): ReactElement {
  return (
    <SkeletonSwap ready={props.view !== undefined} skeleton={TEAM_SKELETON}>
      <TeamState {...props} />
    </SkeletonSwap>
  );
}

function TeamState({
  view,
  now,
  actionsFor,
  busy,
  message,
  below,
}: TeamContentProps): ReactElement {
  if (view === undefined) return TEAM_SKELETON;
  if (view.status === 'refused') {
    return <StatusLine>{REFUSED_MESSAGE}</StatusLine>;
  }
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  return (
    <div className="fd-card">
      <TeamTable
        accounts={view.accounts}
        now={now}
        actionsFor={actionsFor}
        busy={busy}
        message={message}
        below={below}
      />
    </div>
  );
}

function inviteSlot(
  actions: InvitationActions | undefined,
  view: TeamView | undefined,
  open: () => void,
  button: RefObject<HTMLButtonElement | null>,
): { slot?: ReactElement } {
  if (actions === undefined || view?.status !== 'ok') return {};
  return {
    slot: (
      <button
        ref={button}
        type="button"
        className="fd-control fd-invite-button"
        onClick={open}
      >
        {INVITE}
      </button>
    ),
  };
}

function TeamInvitations({
  view,
  actions,
  invites,
  origin,
  copy,
}: {
  view: TeamView | undefined;
  actions: InvitationActions;
  invites: InvitationControls;
  origin: string;
  copy: WriteClipboard | undefined;
}): ReactElement {
  return (
    <>
      {view?.status === 'ok' && (
        <PendingInvitations
          invitations={invites.visible(view.invitations ?? [])}
          feedback={invites.feedback}
          onNewLink={invites.newLink}
          onRevoke={invites.revoke}
        />
      )}
      {invites.dialog !== undefined && (
        <InviteDialog
          view={invites.dialog}
          origin={origin}
          invite={actions.invite}
          onCreated={invites.created}
          onClose={invites.close}
          copy={copy}
        />
      )}
    </>
  );
}

function TeamHeader({
  view,
  actions,
  invites,
}: {
  view: TeamView | undefined;
  actions: InvitationActions | undefined;
  invites: InvitationControls;
}): ReactElement {
  return (
    <PageHeader
      title="Team"
      {...headerSummary(
        view === undefined,
        view?.status === 'ok' ? teamSummary(view.accounts) : undefined,
      )}
      {...inviteSlot(actions, view, invites.open, invites.button)}
    />
  );
}

export function TeamPage(props: TeamPageProps): ReactElement {
  const motion = useRowMotionStore();
  const { invitationActions } = props;
  const moving = useMemo(
    () =>
      invitationActions === undefined
        ? undefined
        : movingInvitations(invitationActions, motion),
    [invitationActions, motion],
  );
  return (
    <RowMotionContext value={motion}>
      <TeamPageBody {...props} invitationActions={moving} />
    </RowMotionContext>
  );
}

function TeamPageBody({
  loadTeam,
  actionsFor,
  changeRole,
  changeActive,
  createResetLink,
  cliActions,
  now: fixedNow,
  invitationActions,
  origin = window.location.origin,
  copy = writeClipboard,
  copiedMs,
}: TeamPageProps): ReactElement {
  const { view, busy, message, run, reload } = useTeamChanges(loadTeam);
  const resets = useTeamResetRows({
    createResetLink,
    origin,
    copy,
    copiedMs,
    run,
    accounts: view?.status === 'ok' ? view.accounts : undefined,
  });
  const status = useStatusActions(changeActive, run);
  const now = useNow(fixedNow);
  const invites = useInvitations(invitationActions, reload);
  const cli = useCliConnections(cliActions, reload, now);
  const rowActions = (account: TeamAccountRow): readonly TeamAction[] =>
    rowActionsOf(account, {
      status,
      changeRole,
      run,
      resets: resets.actionsOf(account),
      extra: actionsFor?.(account) ?? [],
      cli: cli.action,
    });
  return (
    <div className="fd-team-page">
      <TeamHeader view={view} actions={invitationActions} invites={invites} />
      <TeamContent
        view={view}
        now={now}
        actionsFor={rowActions}
        busy={busy}
        message={message}
        below={resets.below}
      />
      {invitationActions !== undefined && (
        <TeamInvitations
          view={view}
          actions={invitationActions}
          invites={invites}
          origin={origin}
          copy={copy}
        />
      )}
      {status.dialog}
      {cli.dialog}
    </div>
  );
}

export function teamRoute(
  props: Omit<TeamPageProps, 'loadTeam'> & { loadTeam?: LoadTeam | undefined },
): ReactElement | undefined {
  const { loadTeam } = props;
  if (loadTeam === undefined) return undefined;
  return (
    <Route path="team" element={<TeamPage {...props} loadTeam={loadTeam} />} />
  );
}
