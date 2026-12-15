import { trailingLength } from '../text/trailing.ts';
import { type ResolvedLink, resolvedLinks } from './message.ts';
import type { DeliveryEvent, Message, WebhookKind } from './types.ts';

export const DISCORD_LIMIT = 2000;

export interface Outgoing {
  kind: WebhookKind;
  event: DeliveryEvent;
  message: Message;
  project: { id: number; name: string; slug: string };
  publicUrl: string | undefined;
  at: Date;
}

function slackText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function slackLink({ label, url }: ResolvedLink): string {
  const href = url.replaceAll('|', '%7C').replaceAll('>', '%3E');
  return `<${href}|${slackText(label).replaceAll('|', '¦')}>`;
}

function joined(
  title: string,
  lines: readonly string[],
  links: readonly string[],
): string {
  const linkLine = links.length === 0 ? [] : [links.join(' · ')];
  return [title, ...lines, ...linkLine].join('\n');
}

function slackBody(outgoing: Outgoing, title: string): unknown {
  const links = resolvedLinks(outgoing.message.links, outgoing.publicUrl);
  return {
    text: joined(
      `*${slackText(title)}*`,
      outgoing.message.lines.map(slackText),
      links.map(slackLink),
    ),
  };
}

export function discordText(text: string): string {
  return text
    .replaceAll(/[\\*_~`|>[\]]/g, (character) => `\\${character}`)
    .replaceAll(/(^|\n)([#-])/g, '$1\\$2');
}

function discordLink({ label, url }: ResolvedLink): string {
  const href = url
    .replaceAll('(', '%28')
    .replaceAll(')', '%29')
    .replaceAll('<', '%3C')
    .replaceAll('>', '%3E');
  return `[${discordText(label)}](<${href}>)`;
}

export function cutDiscord(content: string): string {
  if (content.length <= DISCORD_LIMIT) return content;
  let kept = content.slice(0, DISCORD_LIMIT - 1);
  const last = kept.charCodeAt(kept.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
  const backslashes = trailingLength(kept, '\\');
  if (backslashes % 2 === 1) kept = kept.slice(0, -1);
  return `${kept}…`;
}

function discordContent(outgoing: Outgoing, title: string): string {
  const head = `**${discordText(title)}**`;
  const lines = outgoing.message.lines.map(discordText);
  const links = resolvedLinks(outgoing.message.links, outgoing.publicUrl).map(
    discordLink,
  );
  let content = joined(head, lines, links);
  while (content.length > DISCORD_LIMIT && links.length > 0) {
    links.pop();
    content = joined(head, lines, links);
  }
  return cutDiscord(content);
}

function genericBody(outgoing: Outgoing): unknown {
  const { message, project } = outgoing;
  return {
    event: outgoing.event,
    project: { id: project.id, name: project.name, slug: project.slug },
    title: message.title,
    lines: message.lines,
    links: resolvedLinks(message.links, outgoing.publicUrl),
    data: message.data,
    at: outgoing.at.toISOString(),
  };
}

export function requestBody(outgoing: Outgoing): string {
  const title = `[${outgoing.project.name}] ${outgoing.message.title}`;
  switch (outgoing.kind) {
    case 'slack':
      return JSON.stringify(slackBody(outgoing, title));
    case 'discord':
      return JSON.stringify({
        content: discordContent(outgoing, title),
        allowed_mentions: { parse: [] },
      });
    case 'generic':
      return JSON.stringify(genericBody(outgoing));
  }
}
