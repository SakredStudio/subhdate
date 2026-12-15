// Deploy safety for the shared Worker (review 2026-12-12 B11): `npm run deploy` refuses a dirty tree or another
// branch, runs the tests first, and stamps the commit for /health.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
// @ts-ignore plain .mjs script, no type declarations
import { deployProblems, BUNDLED_DIRS } from '../scripts/deploy.mjs';

const clean = { branch: 'main\n', tracked: '', untracked: '' };
describe('deploy guard', () => {
  it('a clean main tree may deploy', () => expect(deployProblems(clean)).toEqual([]));
  it('another branch is refused', () => expect(deployProblems({ ...clean, branch: 'cl/conv-fixes\n' }).join()).toMatch(/not main/));
  it('a detached HEAD is refused', () => expect(deployProblems({ ...clean, branch: 'HEAD' })).toHaveLength(1));
  it('uncommitted changes anywhere are refused', () => expect(deployProblems({ ...clean, tracked: ' M worker/src/index.ts\n M engine/festivals.ts\n' }).join()).toMatch(/uncommitted changes \(2\)/));
  it('untracked files in the bundled folders are refused', () => expect(deployProblems({ ...clean, untracked: '?? engine/new-rule.ts\n' }).join()).toMatch(/untracked/));
  it('the bundle folders include the engine the reminders cron uses', () => expect(BUNDLED_DIRS).toEqual(expect.arrayContaining(['worker', 'engine'])));
  it('npm run deploy goes through the guard and stamps the commit', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(pkg.scripts.predeploy).toBe('node scripts/deploy.mjs check');
    expect(pkg.scripts.deploy).toBe('node scripts/deploy.mjs deploy');
    expect(fs.readFileSync(new URL('../scripts/deploy.mjs', import.meta.url), 'utf8')).toMatch(/wrangler deploy --var COMMIT:\$\{sha/);
  });
});
