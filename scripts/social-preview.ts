import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadRootEnvFile } from '../src/config/env.ts';
import { launchBrowser } from './browser.ts';

export const SOCIAL_PREVIEW_SVG = join('docs', 'assets', 'social-preview.svg');
export const SOCIAL_PREVIEW_PNG = join('docs', 'assets', 'social-preview.png');
export const SOCIAL_PREVIEW_WIDTH = 1280;
export const SOCIAL_PREVIEW_HEIGHT = 640;
export const SOCIAL_PREVIEW_MAX_BYTES = 1024 * 1024;

export function argumentsError(args: readonly string[]): string | null {
  if (args.length === 0) return null;
  return `pnpm social-preview takes no option, not ${args.join(' ')}`;
}

export function sizeError(bytes: number): string | null {
  if (bytes <= SOCIAL_PREVIEW_MAX_BYTES) return null;
  return `${SOCIAL_PREVIEW_PNG} is ${String(bytes)} bytes, over the 1 MB GitHub accepts for a social preview: simplify ${SOCIAL_PREVIEW_SVG}.`;
}

export function previewPage(svg: string): string {
  return `<!doctype html><html><body style="margin:0">${svg}</body></html>`;
}

async function render(svg: string): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: SOCIAL_PREVIEW_WIDTH, height: SOCIAL_PREVIEW_HEIGHT },
      deviceScaleFactor: 1,
    });
    const tab = await context.newPage();
    await tab.setContent(previewPage(svg));
    await tab.evaluate(async () => {
      await document.fonts.ready;
    });
    return await tab.screenshot({
      clip: {
        x: 0,
        y: 0,
        width: SOCIAL_PREVIEW_WIDTH,
        height: SOCIAL_PREVIEW_HEIGHT,
      },
    });
  } finally {
    await browser.close();
  }
}

async function main(args: readonly string[]): Promise<number> {
  const refused = argumentsError(args);
  if (refused !== null) {
    console.error(refused);
    return 1;
  }
  loadRootEnvFile();
  const png = await render(await readFile(SOCIAL_PREVIEW_SVG, 'utf8'));
  await writeFile(SOCIAL_PREVIEW_PNG, png);
  const tooLarge = sizeError(png.length);
  if (tooLarge !== null) {
    console.error(tooLarge);
    return 1;
  }
  console.log(
    `${SOCIAL_PREVIEW_PNG} (${String(SOCIAL_PREVIEW_WIDTH)} × ${String(SOCIAL_PREVIEW_HEIGHT)}, ${String(png.length)} bytes)`,
  );
  return 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
