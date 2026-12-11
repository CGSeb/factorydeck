import type { ReactElement } from 'react';
import type { SkillListResponse } from '../skills/types.ts';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { skillsSummary } from './skill-view.ts';
import {
  type LoadSkills,
  useRefreshingState,
  useSkillFilters,
} from './skills-api.ts';
import { SkillTable } from './SkillTable.tsx';
import { useStatsHeader } from './stats-header.ts';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import './skills.css';

export interface SkillsPageProps {
  loadSkills: LoadSkills;
}

function SkillsContent({
  response,
  search,
}: {
  response: SkillListResponse | undefined;
  search: string;
}): ReactElement {
  if (response === undefined) return <StatusLine>Loading…</StatusLine>;
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  const { list } = response;
  return (
    <>
      {list.launches === 0 && (
        <StatusLine>No skills launched in this period.</StatusLine>
      )}
      <Panel>
        <SkillTable skills={list.skills} search={search} />
      </Panel>
    </>
  );
}

export function SkillsPage({ loadSkills }: SkillsPageProps): ReactElement {
  const [filters, , search] = useSkillFilters();
  const { response, reloading } = useRefreshingState(
    JSON.stringify(filters),
    () => loadSkills(filters),
    'skills',
  );
  useStatsHeader({
    summary:
      response?.status === 'ok'
        ? skillsSummary(response.list.skills)
        : undefined,
    pending: response === undefined,
    reloading,
  });
  return (
    <ReloadVeil reloading={reloading}>
      <div className="fd-skills">
        <SkillsContent response={response} search={search} />
      </div>
    </ReloadVeil>
  );
}
