import type { ReactElement, ReactNode } from 'react';
import { THEME_LABELS, type Theme } from '../design/theme.ts';
import { AccountMenu, type SidebarAccount } from './AccountMenu.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import { SOURCE_URL } from '../source-url.ts';
import { type RenderLink, renderAnchor } from './link.ts';
import type { Tip, TipHandlers } from './sidebar-state.ts';
import './controls.css';
import './layout.css';
import './sidebar.css';

export interface SidebarBadge {
  count: number;
  tone: 'neutral' | 'danger';
  unit?: string;
}

export interface SidebarLink {
  label: string;
  href: string;
  current: boolean;
  icon: IconName;
  badge?: SidebarBadge | undefined;
}

const BADGE_LIMIT = 99;

export function badgeText(count: number): string {
  return count > BADGE_LIMIT ? `${String(BADGE_LIMIT)}+` : String(count);
}

function shownBadge(link: SidebarLink): SidebarBadge | undefined {
  return link.badge !== undefined && link.badge.count > 0
    ? link.badge
    : undefined;
}

export function linkName(link: SidebarLink): string {
  const badge = shownBadge(link);
  return badge === undefined
    ? link.label
    : `${link.label}, ${String(badge.count)} ${badge.unit ?? 'ready'}`;
}

export function linkTip(link: SidebarLink): string {
  const badge = shownBadge(link);
  return badge === undefined
    ? link.label
    : `${link.label} · ${String(badge.count)} ${badge.unit ?? 'ready'}`;
}

export interface ProjectSlotControl {
  defaultOpen: boolean;
  onClose: (() => void) | undefined;
}

export interface SidebarProject {
  label: string;
  render: (control: ProjectSlotControl) => ReactNode;
}

export interface SidebarRefresh {
  tip: string;
  render: (compact: boolean) => ReactNode;
}

export interface SidebarProps {
  links: readonly SidebarLink[];
  renderLink?: RenderLink;
  project?: SidebarProject | undefined;
  refresh?: SidebarRefresh | undefined;
  account?: SidebarAccount | undefined;
}

export interface ThemeControl {
  theme: Theme;
  onCycle: () => void;
}

const THEME_ICONS: Record<Theme, IconName> = {
  system: 'monitor',
  light: 'sun',
  dark: 'moon',
};

export type TipFor = (text: string) => TipHandlers | undefined;

export const NO_TIP: TipFor = () => undefined;

export function Brand({ folded }: { folded: boolean }): ReactElement {
  return folded ? (
    <span className="fd-brand">
      <Logo />
      <span className="fd-visually-hidden">FactoryDeck</span>
    </span>
  ) : (
    <span className="fd-brand">
      <Logo />
      <span>
        Factory<span className="fd-brand-accent">Deck</span>
      </span>
    </span>
  );
}

export function SidebarTip({
  tip,
}: {
  tip: Tip | undefined;
}): ReactElement | null {
  if (tip === undefined) return null;
  return (
    <span
      className="fd-sidebar-tip"
      role="tooltip"
      aria-hidden="true"
      style={{ top: tip.top, left: tip.left }}
    >
      {tip.text}
    </span>
  );
}

function ThemeButton({
  theme,
  onCycle,
  folded,
  tipFor,
}: ThemeControl & { folded: boolean; tipFor: TipFor }): ReactElement {
  const name = `Theme: ${THEME_LABELS[theme]}`;
  return (
    <button
      type="button"
      className="fd-control fd-sidebar-icon-button fd-sidebar-theme"
      aria-label={name}
      onClick={onCycle}
      {...tipFor(name)}
    >
      <Icon name={THEME_ICONS[theme]} />
      {!folded && (
        <span className="fd-sidebar-label" aria-hidden="true">
          {THEME_LABELS[theme]}
        </span>
      )}
    </button>
  );
}

function LinkContent({
  link,
  folded,
}: {
  link: SidebarLink;
  folded: boolean;
}): ReactElement {
  const badge = shownBadge(link);
  const mark = (className: string): ReactNode =>
    badge === undefined ? null : (
      <span className={className} data-tone={badge.tone} aria-hidden="true">
        {badgeText(badge.count)}
      </span>
    );
  return (
    <>
      <span className="fd-sidebar-link-icon">
        <Icon name={link.icon} />
        {folded && mark('fd-sidebar-pastille')}
      </span>
      <span className={folded ? 'fd-visually-hidden' : 'fd-sidebar-label'}>
        {link.label}
      </span>
      {!folded && mark('fd-sidebar-badge')}
    </>
  );
}

function SidebarNav({
  links,
  renderLink,
  folded,
  tipFor,
}: {
  links: readonly SidebarLink[];
  renderLink: RenderLink;
  folded: boolean;
  tipFor: TipFor;
}): ReactElement {
  return (
    <nav className="fd-sidebar-nav" aria-label="Sections">
      <ul>
        {links.map((link) => (
          <li key={link.href} {...tipFor(linkTip(link))}>
            {renderLink({
              href: link.href,
              className: 'fd-sidebar-link',
              ...(link.current ? { 'aria-current': 'page' } : {}),
              ...(shownBadge(link) === undefined
                ? {}
                : { 'aria-label': linkName(link) }),
              children: <LinkContent link={link} folded={folded} />,
            })}
          </li>
        ))}
      </ul>
    </nav>
  );
}

const CREDIT = 'Open source · by CGSeb';
const SOURCE_LINK_NAME = 'FactoryDeck on GitHub';

function Credit({
  folded,
  tipFor,
}: {
  folded: boolean;
  tipFor: TipFor;
}): ReactElement {
  const link = {
    href: SOURCE_URL,
    target: '_blank',
    rel: 'noreferrer',
    'aria-label': SOURCE_LINK_NAME,
  };
  return folded ? (
    <a
      {...link}
      className="fd-sidebar-icon-button fd-sidebar-credit-icon"
      {...tipFor(`${CREDIT} on GitHub`)}
    >
      <Icon name="github" />
    </a>
  ) : (
    <p className="fd-sidebar-credit">
      <span>{CREDIT}</span>{' '}
      <a {...link} className="fd-sidebar-credit-link">
        <Icon name="github" size={14} />
        GitHub
      </a>
    </p>
  );
}

export interface PanelProps extends SidebarProps {
  id?: string | undefined;
  folded: boolean;
  themeControl: ThemeControl;
  tipFor: TipFor;
  top?: ReactNode;
  projectSlot: ReactNode;
  bottom?: ReactNode;
}

export function SidebarPanel({
  id,
  links,
  renderLink = renderAnchor,
  refresh,
  account,
  folded,
  themeControl,
  tipFor,
  top,
  projectSlot,
  bottom,
}: PanelProps): ReactElement {
  return (
    <aside id={id} className="fd-sidebar" data-folded={folded}>
      <div className="fd-sidebar-brand">
        <Brand folded={folded} />
        {top}
      </div>
      {projectSlot}
      <SidebarNav
        links={links}
        renderLink={renderLink}
        folded={folded}
        tipFor={tipFor}
      />
      <div className="fd-sidebar-bottom">
        {refresh !== undefined && (
          <div className="fd-sidebar-refresh" {...tipFor(refresh.tip)}>
            {refresh.render(folded)}
          </div>
        )}
        <div className="fd-sidebar-actions">
          <ThemeButton {...themeControl} folded={folded} tipFor={tipFor} />
          {bottom}
        </div>
        <Credit folded={folded} tipFor={tipFor} />
        {account !== undefined && (
          <AccountMenu
            account={account}
            folded={folded}
            tip={tipFor}
            renderLink={renderLink}
          />
        )}
      </div>
    </aside>
  );
}
