import type { ReactElement } from 'react';
import type { SkillListResponse } from '../skills/types.ts';
import { Panel } from './components/Panel.tsx';
import { Skeleton, SkeletonSwap } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { skillsSummary } from './skill-view.ts';
import {
  type LoadSkills,
  useRefreshingState,
  useSkillFilters,
} from './skills-api.ts';
import { SKILL_SHARE_TITLE, SkillShareBar } from './SkillShareBar.tsx';
import { SkillTable } from './SkillTable.tsx';
import { useStatsHeader } from './stats-header.ts';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import './skills.css';

export interface SkillsPageProps {
  loadSkills: LoadSkills;
}

const SKELETON_ROWS = 7;
const SKELETON_COLUMNS = ['28%', '10%', '10%', '14%', '26%'];

function ShareHead(): ReactElement {
  return (
    <div className="fd-panel-head">
      <h2 className="fd-panel-heading">{SKILL_SHARE_TITLE}</h2>
      <span className="fd-skill-share-caption">sorted by tokens</span>
    </div>
  );
}

function SkillsSkeleton(): ReactElement {
  return (
    <Panel>
      <ShareHead />
      <Skeleton>
        <div className="fd-skeleton-shape fd-skill-share-shape" />
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton.Row key={index} columns={SKELETON_COLUMNS} />
        ))}
      </Skeleton>
    </Panel>
  );
}

function SkillsContent({
  response,
  search,
}: {
  response: SkillListResponse | undefined;
  search: string;
}): ReactElement {
  if (response === undefined) return <SkillsSkeleton />;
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
        <ShareHead />
        <SkillShareBar skills={list.skills} />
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
        <SkeletonSwap
          ready={response !== undefined}
          skeleton={<SkillsSkeleton />}
        >
          <SkillsContent response={response} search={search} />
        </SkeletonSwap>
      </div>
    </ReloadVeil>
  );
}
