import {
  decryptConnectionToken,
  decryptProjectTrackerToken,
} from '../team/token-cipher.ts';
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
    return decryptProjectTrackerToken(
      key,
      stored.id,
      stored.ownToken.ciphertext,
    );
  }
  return decryptConnectionToken(key, connection.id, connection.tokenCiphertext);
}
