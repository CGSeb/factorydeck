import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { select } from '../overview/query.ts';
import { emptyCounts, totalTokens } from '../overview/tokens.ts';
import type { ThreadTokens } from './types.ts';
import { USAGE_SUMS, type Usage, usageBy } from './usage.ts';

export interface SessionsUsage {
  usages: Map<string, Usage>;
  threadTokensOf: (id: string, tokens: number) => ThreadTokens;
}

export async function usageOfSessions(
  db: Database,
  ids: string[],
): Promise<SessionsUsage> {
  const rows =
    ids.length === 0
      ? []
      : await select(
          db,
          sql`select a.session_id, a.sub_agent_id is not null as is_sub_agent, ${USAGE_SUMS}
            from api_call a
            where a.session_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )})
            group by a.session_id, a.model, is_sub_agent`,
        );
  const subAgentUsages = usageBy(
    rows.filter((row) => row['is_sub_agent'] === true),
    'session_id',
  );
  return {
    usages: usageBy(rows, 'session_id'),
    threadTokensOf: (id, tokens) => {
      const subAgents = totalTokens(
        subAgentUsages.get(id)?.tokens ?? emptyCounts(),
      );
      return { mainThread: tokens - subAgents, subAgents };
    },
  };
}
