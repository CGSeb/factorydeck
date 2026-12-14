import type {
  InvitationsResponse,
  TeamInvitation,
  TeamResponse,
} from '../team/types.ts';
import { defaultFetch, isResponse, refusedOn403 } from './api-client.ts';

export { REFUSED_RETRY_SECONDS } from './api-client.ts';

type TeamOk = Extract<TeamResponse, { status: 'ok' }> & {
  invitations?: readonly TeamInvitation[] | undefined;
};

export type TeamView =
  | TeamOk
  | Extract<TeamResponse, { status: 'unreachable' }>
  | { status: 'refused'; refreshSeconds: number };

export type LoadTeam = () => Promise<TeamView | undefined>;

export function teamLoader(fetchImpl: typeof fetch = defaultFetch): LoadTeam {
  return async () => {
    try {
      const response = await fetchImpl('/api/team/accounts');
      const refused = refusedOn403(response.status);
      if (refused !== undefined) return refused;
      if (response.status !== 200 && response.status !== 503) return undefined;
      const body: unknown = await response.json();
      if (!isResponse<TeamResponse>(body)) return undefined;
      if (body.status === 'ok' && !Array.isArray(body.accounts)) {
        return undefined;
      }
      return body;
    } catch {
      return undefined;
    }
  };
}

export function withInvitations(
  loadTeam: LoadTeam,
  loadInvitations: () => Promise<InvitationsResponse | undefined>,
): LoadTeam {
  return async () => {
    const [team, invitations] = await Promise.all([
      loadTeam(),
      loadInvitations(),
    ]);
    if (team?.status !== 'ok') return team;
    if (invitations === undefined) return undefined;
    if (invitations.status === 'unreachable') return invitations;
    return { ...team, invitations: invitations.invitations };
  };
}
