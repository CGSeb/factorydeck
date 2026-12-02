import path from 'node:path';

export interface PathPlaces {
  project: string;
  repo: string;
  home: string;
}

function inside(folder: string, file: string): string | undefined {
  const relative = path.relative(folder, file);
  if (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return undefined;
  }
  return relative;
}

export function shownPath(raw: string, places: PathPlaces): string {
  const file = path.resolve(places.repo, raw);
  const inProject = inside(places.project, file);
  if (inProject !== undefined) return inProject;
  const inHome = inside(places.home, file);
  if (inHome !== undefined) return `~/${inHome}`;
  return file;
}
