import { type ReactElement, useMemo } from 'react';
import { renderMarkdown } from '../markdown.ts';
import './markdown.css';

export interface MarkdownProps {
  source: string;
  blockLevel: number;
}

export function Markdown({ source, blockLevel }: MarkdownProps): ReactElement {
  const html = useMemo(
    () => renderMarkdown(source, blockLevel),
    [source, blockLevel],
  );
  return (
    <div className="fd-markdown" dangerouslySetInnerHTML={{ __html: html }} />
  );
}
