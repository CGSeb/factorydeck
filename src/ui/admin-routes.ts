import { Fragment, type ReactElement, createElement } from 'react';
import { type ProjectsSources, projectsRoute } from './projects-route.ts';
import { type TeamSources, teamRoute } from './TeamPage.tsx';
import { type TrackersSources, trackersRoute } from './TrackersPage.tsx';

export interface AdminSources
  extends TeamSources, ProjectsSources, TrackersSources {}

export function adminRoutes(props: AdminSources): ReactElement {
  return createElement(
    Fragment,
    null,
    teamRoute(props),
    projectsRoute(props),
    trackersRoute(props),
  );
}
