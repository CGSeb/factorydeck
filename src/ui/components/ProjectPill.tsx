import type { ReactElement } from 'react';
import { type ProjectOption, projectText } from '../../projects/label.ts';
import { Select } from './Select.tsx';
import './controls.css';

export const ALL_PROJECTS = 'All projects';

export interface ProjectPillProps {
  value: string | undefined;
  projects: ProjectOption[];
  onChange: (project: string | undefined) => void;
  defaultOpen?: boolean | undefined;
  onClose?: (() => void) | undefined;
}

function projectOptions(
  value: string | undefined,
  projects: ProjectOption[],
): ProjectOption[] {
  return value === undefined ||
    projects.some((option) => option.project === value)
    ? projects
    : [...projects, { project: value, name: value }];
}

function tooltipOf(
  value: string | undefined,
  options: ProjectOption[],
): string {
  const selected = options.find((option) => option.project === value);
  if (selected === undefined) return ALL_PROJECTS;
  const { text, title } = projectText(selected.project, selected.name);
  return title === undefined || title.includes('\n')
    ? (title ?? text)
    : `${text}\n${title}`;
}

export function projectLabel(
  value: string | undefined,
  projects: ProjectOption[],
): string {
  const selected = projectOptions(value, projects).find(
    (option) => option.project === value,
  );
  return selected === undefined
    ? ALL_PROJECTS
    : projectText(selected.project, selected.name).text;
}

export function ProjectPill({
  value,
  projects,
  onChange,
  defaultOpen,
  onClose,
}: ProjectPillProps): ReactElement {
  const options = projectOptions(value, projects);
  return (
    <Select
      className="fd-control fd-select-trigger fd-project-pill"
      ariaLabel="Project"
      title={tooltipOf(value, options)}
      value={value ?? ''}
      align="end"
      defaultOpen={defaultOpen}
      onClose={onClose}
      options={[
        { value: '', label: ALL_PROJECTS },
        ...options.map((option) => ({
          value: option.project,
          label: projectText(option.project, option.name).text,
        })),
      ]}
      onChange={(next) => onChange(next || undefined)}
    />
  );
}
