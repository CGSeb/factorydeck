import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { withFakeGithubApi } from './github-app.ts';

withFakeGithubApi(https);
syncBuiltinESMExports();
