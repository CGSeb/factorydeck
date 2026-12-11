import { createContext, useContext } from 'react';

export interface TableRise {
  quiet: boolean;
  risen?: Set<string>;
}

export const TableRiseContext = createContext<TableRise | null>(null);

export function useTableRise(): TableRise | null {
  return useContext(TableRiseContext);
}

export function isUnreachableAnswer(response: unknown): boolean {
  return (
    typeof response === 'object' &&
    response !== null &&
    'status' in response &&
    response.status === 'unreachable'
  );
}

export function noteAnswer(rise: TableRise | null, response: unknown): void {
  if (rise !== null && isUnreachableAnswer(response)) rise.quiet = true;
}
