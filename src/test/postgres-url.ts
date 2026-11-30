import { loadRootEnvFile } from '../config/env.ts';

/** URL of the PostgreSQL server the database tests use: `DATABASE_URL`, from the environment or the root `.env`. */
export function postgresUrl(): string {
  loadRootEnvFile();
  const url = process.env['DATABASE_URL'];
  if (url === undefined || url === '') {
    throw new Error(
      'Database tests need DATABASE_URL: set it in the root .env (pnpm db:up) or in the environment.',
    );
  }
  return url;
}
