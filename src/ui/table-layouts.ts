import type { TableColumn, TableLayout } from './components/table-columns.ts';
import { GIT_HOST } from './git-host-view.ts';

function actions(width: string): TableColumn {
  return { label: 'Actions', width, hiddenLabel: true };
}

export const TEAM_TABLE: TableLayout = {
  minWidth: '40rem',
  columns: [
    { label: 'Name', width: '' },
    { label: 'Email', width: '' },
    { label: 'Role', width: '6.5rem' },
    { label: 'Status', width: '7.5rem' },
    { label: 'Last sign-in', width: '7.5rem' },
    { label: 'CLI', width: '3.5rem', numeric: true },
    actions('3.5rem'),
  ],
};

export const PROJECTS_TABLE: TableLayout = {
  minWidth: '40rem',
  columns: [
    { label: 'Name', width: '20%' },
    { label: 'Remote', width: '' },
    { label: GIT_HOST, width: '7.5rem' },
    { label: 'Slug', width: '7.5rem' },
    { label: 'Added', width: '6.5rem' },
    actions('7rem'),
  ],
};

export const TRACKERS_TABLE: TableLayout = {
  minWidth: '40rem',
  columns: [
    { label: 'Name', width: '15%' },
    { label: 'Kind', width: '5rem' },
    { label: 'Site', width: '10rem' },
    { label: 'Default team or project', width: '7rem' },
    { label: 'Key', width: '' },
    actions('9.5rem'),
  ],
};

export const CLI_TABLE: TableLayout = {
  minWidth: '40rem',
  columns: [
    { label: 'Machine', width: '' },
    { label: 'Connected', width: '10rem' },
    { label: 'Last used', width: '10rem' },
    actions('9rem'),
  ],
};
