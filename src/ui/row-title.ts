const PROJECT = '.fd-row-project';

export function titled(name: string | RegExp): RegExp {
  if (typeof name !== 'string') return name;
  return new RegExp(`^${name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}(?!\\d)`);
}

export function titleText(header: Element): string {
  return [...header.childNodes]
    .filter((node) => !(node instanceof Element && node.matches(PROJECT)))
    .map((node) => node.textContent)
    .join('');
}

export function rowProject(header: Element): string | null {
  return header.querySelector(PROJECT)?.textContent ?? null;
}
