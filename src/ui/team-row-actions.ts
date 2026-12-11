import type { TeamAccountRow } from '../team/types.ts';
import type { ChangeRole } from './role-change-api.ts';
import type { RunChange, StatusActions } from './team-status-actions.ts';
import type { TeamAction } from './TeamTable.tsx';
import { roleActionLabel } from './team-view.ts';

function roleActions(
  account: TeamAccountRow,
  changeRole: ChangeRole | undefined,
  run: RunChange,
): TeamAction[] {
  if (changeRole === undefined || !account.active) return [];
  return [
    {
      label: roleActionLabel(account.role),
      onSelect: ({ id }) => {
        run(id, () =>
          changeRole(id, account.role === 'manager' ? 'dev' : 'manager'),
        );
      },
    },
  ];
}

export interface RowActionSources {
  status: StatusActions;
  changeRole: ChangeRole | undefined;
  run: RunChange;
  resets: readonly TeamAction[];
  extra: readonly TeamAction[];
  cli: TeamAction | undefined;
}

export function rowActionsOf(
  account: TeamAccountRow,
  { status, changeRole, run, resets, extra, cli }: RowActionSources,
): readonly TeamAction[] {
  const actions = status.actionsFor(account, [
    ...roleActions(account, changeRole, run),
    ...resets,
    ...extra,
    ...(cli === undefined ? [] : [cli]),
  ]);
  return cli === undefined || actions.includes(cli)
    ? actions
    : [...actions, cli];
}
