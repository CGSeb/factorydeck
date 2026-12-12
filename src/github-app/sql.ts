import { sql } from 'drizzle-orm';
import { githubApp, githubAppRepository, project } from '../db/schema.ts';

export const GITHUB_APP_HOST = 'github.com';

const projectHost = sql<string>`split_part(${project.remote}, '/', 1)`;

const appStoredForProject = sql`${githubApp.host} = ${projectHost} and ${githubApp.appId} is not null`;

export const appInstalledForProject = sql<boolean>`exists (select 1 from ${githubApp} inner join ${githubAppRepository} on ${githubAppRepository.remote} = ${project.remote} where ${appStoredForProject} and ${githubAppRepository.installationId} is not null)`;

export const appRemovalsOfProject = sql<
  number | null
>`(select ${githubApp.removals} from ${githubApp} where ${appStoredForProject})`;
