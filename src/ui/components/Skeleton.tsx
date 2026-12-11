import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { prefersReducedMotion } from '../design/motion.ts';
import './skeleton.css';

export const SKELETON_FADE_MS = 200;

export interface SkeletonProps {
  children: ReactNode;
}

export interface SkeletonLineProps {
  width?: string;
}

export interface SkeletonRowProps {
  columns: readonly string[];
}

export interface SkeletonCardProps {
  height?: string;
}

export interface SkeletonBarProps {
  width?: string;
}

export interface SkeletonTextProps {
  width?: string;
}

function SkeletonText({ width = '12rem' }: SkeletonTextProps): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-skeleton-shape fd-skeleton-text"
      style={{ width }}
    />
  );
}

function SkeletonLine({ width = '100%' }: SkeletonLineProps): ReactElement {
  return (
    <div
      aria-hidden="true"
      className="fd-skeleton-shape fd-skeleton-line"
      style={{ width }}
    />
  );
}

function SkeletonRow({ columns }: SkeletonRowProps): ReactElement {
  return (
    <div aria-hidden="true" className="fd-skeleton-row">
      {columns.map((width, index) => (
        <div
          key={index}
          className="fd-skeleton-shape fd-skeleton-line"
          style={{ width }}
        />
      ))}
    </div>
  );
}

function SkeletonCard({ height = '120px' }: SkeletonCardProps): ReactElement {
  return (
    <div
      aria-hidden="true"
      className="fd-skeleton-shape fd-skeleton-card"
      style={{ height }}
    />
  );
}

function SkeletonBar({ width = '100%' }: SkeletonBarProps): ReactElement {
  return (
    <div
      aria-hidden="true"
      className="fd-skeleton-shape fd-skeleton-bar"
      style={{ width }}
    />
  );
}

export function Skeleton({ children }: SkeletonProps): ReactElement {
  return (
    <div className="fd-skeleton" role="status" aria-label="Loading">
      {children}
    </div>
  );
}

Skeleton.Line = SkeletonLine;
Skeleton.Row = SkeletonRow;
Skeleton.Card = SkeletonCard;
Skeleton.Bar = SkeletonBar;
Skeleton.Text = SkeletonText;

export interface SkeletonSwapProps {
  ready: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}

export function SkeletonSwap({
  ready,
  skeleton,
  children,
}: SkeletonSwapProps): ReactElement {
  const [shownReady, setShownReady] = useState(ready);
  const [leaving, setLeaving] = useState(false);
  if (shownReady !== ready) {
    setShownReady(ready);
    setLeaving(ready && !prefersReducedMotion());
  }

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => {
      setLeaving(false);
    }, SKELETON_FADE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [leaving]);

  return (
    <div className="fd-skeleton-swap">
      {ready ? children : skeleton}
      {ready && leaving ? (
        <div className="fd-skeleton-leaving" aria-hidden="true" inert>
          {skeleton}
        </div>
      ) : null}
    </div>
  );
}
