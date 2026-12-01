import { PARSER_VERSION } from '../../src/cli-ingest/batch.ts';
import packageJson from '../package.json' with { type: 'json' };

export const CLI_VERSION = packageJson.version;

export const VERSION_LINES = [
  `factorydeck ${CLI_VERSION}`,
  `parser ${PARSER_VERSION}`,
];
