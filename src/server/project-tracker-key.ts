import { decryptSecret } from '../team/token-cipher.ts';
import type { StoredConnection } from '../trackers/connections.ts';
import type { StoredProjectTracker } from '../trackers/project-tracker-read.ts';

export function keyOf(
  key: Buffer,
  stored: StoredProjectTracker,
  connection: StoredConnection,
  token: string | null | undefined,
): string | undefined {
  if (typeof token === 'string') return token;
  if (token === undefined && stored.ownToken !== null) {
    return decryptSecret(
      key,
      { kind: 'project-tracker', projectId: stored.id },
      stored.ownToken.ciphertext,
    );
  }
  return decryptSecret(
    key,
    { kind: 'connection', connectionId: connection.id },
    connection.tokenCiphertext,
  );
}
