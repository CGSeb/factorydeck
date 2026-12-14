import path from 'node:path';
import { pathUnder } from '../../../src/ingest/inside.ts';

export interface PathPlaces {
  project: string;
  repo: string;
  home: string;
}

export function shownPath(raw: string, places: PathPlaces): string {
  const file = path.resolve(places.repo, raw);
  const inProject = pathUnder(places.project, file);
  if (inProject !== undefined) return inProject;
  const inHome = pathUnder(places.home, file);
  if (inHome !== undefined) return `~/${inHome}`;
  return file;
}
