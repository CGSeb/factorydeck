import type { ReactElement, ReactNode } from 'react';
import { OPENS_IN_NEW_TAB, type TokenLink } from './token-links.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';

export function NewTabLink({
  href,
  children,
  className = 'fd-panel-link',
  primary,
}: {
  href: string;
  children: ReactNode;
  className?: string | undefined;
  primary?: boolean | undefined;
}): ReactElement {
  return (
    <a
      className={className}
      data-primary={primary === true ? 'true' : undefined}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <span className="fd-visually-hidden">{OPENS_IN_NEW_TAB}</span>
    </a>
  );
}

export function TokenLinkLines({
  fieldId,
  link,
}: {
  fieldId: string;
  link: TokenLink;
}): ReactElement {
  return (
    <>
      <p className="fd-token-link">
        <NewTabLink href={link.href}>{link.label}</NewTabLink>
      </p>
      <p id={`${fieldId}-hint`} className="fd-setup-hint fd-token-hint">
        {link.hint}
      </p>
    </>
  );
}
