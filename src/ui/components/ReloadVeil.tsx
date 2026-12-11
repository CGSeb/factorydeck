import type { ReactElement, ReactNode } from 'react';
import './layout.css';

export interface ReloadVeilProps {
  reloading: boolean;
  stack?: boolean;
  children: ReactNode;
}

export function ReloadVeil({
  reloading,
  stack = false,
  children,
}: ReloadVeilProps): ReactElement {
  return (
    <div
      className={stack ? 'fd-reload-veil fd-reload-stack' : 'fd-reload-veil'}
      aria-busy={reloading || undefined}
    >
      {children}
    </div>
  );
}
