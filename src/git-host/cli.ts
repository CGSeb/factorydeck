import { loadRootEnvFile, validateEnv } from '../config/env.ts';
import { createDatabase } from '../db/client.ts';
import { secretKey } from '../team/token-cipher.ts';
import { collect } from './collect.ts';
import { collectReport } from './collect-report.ts';

loadRootEnvFile();
const env = validateEnv(process.env);
const { db, close } = createDatabase(env.DATABASE_URL);
try {
  const report = collectReport(
    await collect(db, {
      secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
    }),
  );
  for (const line of report.stdout) console.log(line);
  for (const line of report.stderr) console.error(line);
  if (report.exitCode !== 0) process.exitCode = report.exitCode;
} finally {
  await close();
}
