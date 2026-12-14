import { defaultFetch, failed } from './api-client.ts';
import {
  type AccountChangeOutcome,
  accountChangeOutcome,
} from './role-change-api.ts';

export type ChangeActive = (
  accountId: number,
  active: boolean,
) => Promise<AccountChangeOutcome>;

export function activeChanger(
  fetchImpl: typeof fetch = defaultFetch,
): ChangeActive {
  return async (accountId, active) => {
    try {
      const response = await fetchImpl(`/api/team/accounts/${accountId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      return await accountChangeOutcome(response);
    } catch {
      return failed();
    }
  };
}
