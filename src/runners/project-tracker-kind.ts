import { sql } from 'drizzle-orm';
import { project, trackerConnection } from '../db/schema.ts';

export const projectTrackerKind = sql<
  string | null
>`(select ${trackerConnection.kind} from ${trackerConnection} where ${trackerConnection.id} = ${project.trackerConnectionId})`;
