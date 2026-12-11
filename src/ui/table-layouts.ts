import type { TableColumn, TableLayout } from './components/table-columns.ts';
import { GIT_HOST } from './git-host-view.ts';

function actions(width: string): TableColumn {
  return { label: 'Actions', width, hiddenLabel: true };
}

export const TEAM_TABLE: TableLayout = {
  minWidth: '54rem',
  columns: [
    { label: 'Name', width: '' },
    { label: 'Email', width: '' },
    { label: 'Role', width: '7.5rem' },
    { label: 'Status', width: '8.5rem' },
    { label: 'Last sign-in', width: '8.5rem' },
    { label: 'CLI', width: '4rem', numeric: true },
    actions('4rem'),
  ],
};

export const PROJECTS_TABLE: TableLayout = {
  minWidth: '60rem',
  columns: [
    { label: 'Name', width: '20%' },
    { label: 'Remote', width: '' },
    { label: GIT_HOST, width: '9rem' },
    { label: 'Slug', width: '9rem' },
    { label: 'Added', width: '8rem' },
    actions('8rem'),
  ],
};

export const TRACKERS_TABLE: TableLayout = {
  minWidth: '64rem',
  columns: [
    { label: 'Name', width: '15%' },
    { label: 'Kind', width: '6rem' },
    { label: 'Site', width: '14rem' },
    { label: 'Default team or project', width: '11rem' },
    { label: 'Key', width: '' },
    actions('11rem'),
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
