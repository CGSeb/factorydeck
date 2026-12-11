import type { ReactElement, ReactNode } from 'react';
import './layout.css';

export function Aside({
  children,
  reloading = false,
}: {
  children: ReactNode;
  reloading?: boolean;
}): ReactElement {
  return (
    <div className="fd-aside fd-reload-veil" aria-busy={reloading || undefined}>
      {children}
    </div>
  );
}
