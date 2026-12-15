// Safe deploy for the ShubhDate Worker, which also serves /v1/play/ack for the studio's 15 other Play apps
// (review 2026-12-12 B11). `npm run deploy` (in worker/) runs:
//   predeploy -> node scripts/deploy.mjs check   refuse a dirty tree or a branch other than main, then run the
//                                                Worker tests and the Worker typecheck
//   deploy    -> node scripts/deploy.mjs deploy  wrangler deploy --var COMMIT:<sha>, so /health shows which commit is live
// Never run a bare `wrangler deploy`: it ships whatever is on disk, untested and unstamped.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const WORKER = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.dirname(WORKER);
/** Folders whose untracked files could end up in the bundle (the Worker imports the engine for reminders). */
export const BUNDLED_DIRS = ['worker', 'engine', 'i18n'];

/**
 * What stands in the way of a deploy. Pure, so it can be tested.
 * @param {{ branch: string, tracked: string, untracked: string }} s
 *   branch: `git rev-parse --abbrev-ref HEAD`; tracked: `git status --porcelain --untracked-files=no`;
 *   untracked: `git status --porcelain --untracked-files=all -- worker engine i18n`
 * @returns {string[]} empty = good to go
 */
export function deployProblems({ branch, tracked, untracked }) {
  const out = [];
  if (branch.trim() !== 'main') out.push(`on branch "${branch.trim()}", not main: switch to main first`);
  const changed = tracked.split('\n').map(l => l.trimEnd()).filter(Boolean);
  if (changed.length) out.push(`uncommitted changes (${changed.length}): commit or discard them first\n  ${changed.slice(0, 10).join('\n  ')}`);
  const loose = untracked.split('\n').map(l => l.trimEnd()).filter(l => l.startsWith('??'));
  if (loose.length) out.push(`untracked files where the bundle is built from (${loose.length}): add or remove them first\n  ${loose.slice(0, 10).join('\n  ')}`);
  return out;
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
const run = (cmd, cwd) => { console.log(`> ${cmd}`); return spawnSync(cmd, { cwd, stdio: 'inherit', shell: true }).status === 0; };

function check() {
  const problems = deployProblems({ branch: git('rev-parse', '--abbrev-ref', 'HEAD'), tracked: git('status', '--porcelain', '--untracked-files=no'), untracked: git('status', '--porcelain', '--untracked-files=all', '--', ...BUNDLED_DIRS) });
  if (problems.length) { console.error(`Deploy refused:\n- ${problems.join('\n- ')}`); process.exit(1); }
  try { git('merge-base', '--is-ancestor', 'HEAD', 'origin/main'); } catch { console.warn('Note: this commit is not on origin/main (not pushed), so CI has not tested it. Push first if you can.'); }
  if (!run('npx vitest run', WORKER)) { console.error('Deploy refused: Worker tests failed.'); process.exit(1); }
  if (!run('npx tsc --noEmit -p worker/tsconfig.json', ROOT)) { console.error('Deploy refused: Worker typecheck failed.'); process.exit(1); }
}

function deploy() {
  const sha = git('rev-parse', 'HEAD').trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) { console.error('Deploy refused: could not read the commit.'); process.exit(1); }
  // check() ran as predeploy; the tree is checked again here in case this script was started on its own
  const problems = deployProblems({ branch: git('rev-parse', '--abbrev-ref', 'HEAD'), tracked: git('status', '--porcelain', '--untracked-files=no'), untracked: git('status', '--porcelain', '--untracked-files=all', '--', ...BUNDLED_DIRS) });
  if (problems.length) { console.error(`Deploy refused:\n- ${problems.join('\n- ')}`); process.exit(1); }
  const extra = process.argv.slice(3).map(a => JSON.stringify(a)).join(' ');
  if (!run(`npx wrangler deploy --var COMMIT:${sha.slice(0, 12)}${extra ? ` ${extra}` : ''}`, WORKER)) process.exit(1);
  console.log(`Deployed ${sha.slice(0, 12)}. Check: curl <worker url>/health shows "commit":"${sha.slice(0, 12)}", "play":true, "signing":true`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  if (mode === 'check') check();
  else if (mode === 'deploy') deploy();
  else { console.error('usage: node scripts/deploy.mjs check|deploy'); process.exit(2); }
}
