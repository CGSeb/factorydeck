import { type FakeLinearData, fakeLinear } from '../demo/fake-linear.ts';
import type { IssueReader } from '../git-host/parse.ts';
import { linearClient } from '../trackers/linear-client.ts';
import {
  type LinearFilters,
  linearIssueReader,
} from '../trackers/linear-issues.ts';
import type { LinearRequest } from '../trackers/linear.ts';
import { workspace } from './linear-collect.ts';

export const MAPPED = new Set(['Ready for agent']);
export const ENG: LinearFilters = { team: 'ENG', project: null, label: null };

export interface LinearReaderRun {
  calls: LinearRequest[];
  reader: IssueReader;
}

export function linearReaderOn(
  data: FakeLinearData,
  filters: LinearFilters = ENG,
  limit?: number,
): LinearReaderRun {
  const calls: LinearRequest[] = [];
  const fake = fakeLinear(data);
  const client = linearClient({
    transport: (request) => {
      calls.push(request);
      return fake(request);
    },
    key: 'lin_api_demo_factorydeck',
    ...(limit === undefined ? {} : { limit }),
  });
  return {
    calls,
    reader: linearIssueReader({ client, filters, mapped: MAPPED }),
  };
}

export function readerOf(
  issues: Parameters<typeof workspace>[0],
  filters: LinearFilters = ENG,
): LinearReaderRun {
  return linearReaderOn(workspace(issues), filters);
}
