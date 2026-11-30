import type { ProjectOption } from './label.ts';

export interface FactoryStatus {
  hasSessions: boolean;
  pendingRemoteCount: number;
  projects: ProjectOption[];
  bugTickets: string[];
}

export type FactoryResponse =
  | ({ status: 'ok'; refreshSeconds: number } & FactoryStatus)
  | { status: 'unreachable'; refreshSeconds: number };
