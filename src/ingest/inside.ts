import path from 'node:path';

/**
 * The path of `target` relative to `folder` when `target` lies under it, or `undefined`
 * when it is outside, on another drive, or the folder itself.
 */
export function pathUnder(folder: string, target: string): string | undefined {
  const relative = path.relative(folder, target);
  if (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return undefined;
  }
  return relative;
}

/** Whether `target` is the folder itself or lies under it. */
export function isInside(target: string, folder: string): boolean {
  return (
    path.relative(folder, target) === '' ||
    pathUnder(folder, target) !== undefined
  );
}
