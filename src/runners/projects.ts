export const PROJECTS_FORMAT_ERROR =
  'Projects must be "all" or a list of project ids';
export const PROJECTS_EMPTY_ERROR = 'Select at least one project';

export type Projects = 'all' | number[];

export interface NamedProject {
  id: number;
  name: string;
}

export type ProjectList = 'all' | NamedProject[];

export type CheckedProjects<T = Projects> =
  { ok: true; projects: T } | { ok: false; error: string; field: 'projects' };

function isProjectId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function refused(error: string): {
  ok: false;
  error: string;
  field: 'projects';
} {
  return { ok: false, error, field: 'projects' };
}

export function checkFormat(value: unknown, allowNull: false): CheckedProjects;
export function checkFormat(
  value: unknown,
  allowNull: true,
): CheckedProjects<Projects | null>;
export function checkFormat(
  value: unknown,
  allowNull: boolean,
): CheckedProjects<Projects | null> {
  if (value === 'all') return { ok: true, projects: 'all' };
  if (value === null && allowNull) return { ok: true, projects: null };
  if (!Array.isArray(value)) return refused(PROJECTS_FORMAT_ERROR);
  const entries: unknown[] = value;
  if (!entries.every(isProjectId)) return refused(PROJECTS_FORMAT_ERROR);
  return { ok: true, projects: [...new Set(entries)] };
}

export function checkNotEmpty<T extends Projects | null>(
  checked: CheckedProjects<T>,
): CheckedProjects<T> {
  if (checked.ok && Array.isArray(checked.projects)) {
    if (checked.projects.length === 0) return refused(PROJECTS_EMPTY_ERROR);
  }
  return checked;
}

export function unknownProjectMessage(id: number): string {
  return `Unknown project ${String(id)}`;
}

export function allows(projects: Projects, projectId: number): boolean {
  return projects === 'all' || projects.includes(projectId);
}

export function namedList(
  projects: Projects,
  names: ReadonlyMap<number, string>,
): ProjectList {
  if (projects === 'all') return 'all';
  return projects
    .flatMap((id) => {
      const name = names.get(id);
      return name === undefined ? [] : [{ id, name }];
    })
    .sort((left, right) => {
      const leftName = left.name.toLowerCase();
      const rightName = right.name.toLowerCase();
      if (leftName !== rightName) return leftName < rightName ? -1 : 1;
      return left.id - right.id;
    });
}
