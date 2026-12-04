import { chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const FAKE_DOCKER = [
  'if [ -f "$FAKE_DIR/hang" ] && grep -qxF -- "$*" "$FAKE_DIR/hang"; then',
  `  trap 'printf "%s\\n" "$*" >> "$FAKE_DIR/terms"' TERM`,
  '  while true; do sleep 0.02; done',
  'fi',
  'case "$*" in',
  '  info) [ -f "$FAKE_DIR/no-daemon" ] && exit 1; exit 0 ;;',
  '  "compose version") [ -f "$FAKE_DIR/no-compose" ] && exit 1; exit 0 ;;',
  '  "compose ls -a --format json") [ -f "$FAKE_DIR/ls.sh" ] && . "$FAKE_DIR/ls.sh"; cat "$FAKE_DIR/ls.json" 2>/dev/null || echo "[]" ;;',
  '  *" up -d --wait") pwd > "$FAKE_DIR/up-cwd.txt"; [ -f "$FAKE_DIR/up.sh" ] && . "$FAKE_DIR/up.sh" ;;',
  '  *" port db 5432") echo "0.0.0.0:49153" ;;',
  '  *" port cache 6379") echo "[::]:49154" ;;',
  '  *" port "*) echo "no port" >&2; exit 1 ;;',
  '  *" down -v --remove-orphans") [ -f "$FAKE_DIR/down.sh" ] && . "$FAKE_DIR/down.sh" ;;',
  `  *" config --services") printf 'db\\ncache\\n' ;;`,
  `  *" ps -a --format json") echo '{"Service":"db","State":"running","Health":"healthy"}'; echo '{"Service":"cache","State":"running","Health":"starting"}' ;;`,
  'esac',
  'exit 0',
].join('\n');

export async function fakeDocker(
  bin: string,
  body = FAKE_DOCKER,
): Promise<void> {
  const script = [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$FAKE_DIR/docker.log"',
    'wait_for() { while [ ! -f "$FAKE_DIR/$1" ]; do sleep 0.02; done; }',
    body,
    '',
  ].join('\n');
  await writeFile(path.join(bin, 'docker'), script);
  await chmod(path.join(bin, 'docker'), 0o755);
}
