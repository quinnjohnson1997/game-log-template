// Cloudflare keeps build settings and app settings apart, and the app can't read the build ones.
// This runs before each publish: any of these names found in the build settings is saved on the
// Worker as a real secret. Values are never printed or written to a file. With none set, it does nothing.
import { spawnSync } from 'node:child_process';

const NAMES = ['APP_PASSWORD', 'RAWG_KEY', 'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'BACKUP_TOKEN', 'UPDATE_REPO', 'UPDATE_TOKEN'];
const found = Object.fromEntries(NAMES.map(n => [n, process.env[n]?.trim()]).filter(([, v]) => v));
const names = Object.keys(found);

if (process.env.WORKERS_CI !== '1') process.exit(0); // only inside Cloudflare's own builds
if (!names.length) { console.log('No app secrets in the build settings.'); process.exit(0); }

const run = spawnSync('npx', ['wrangler', 'secret', 'bulk'], { input: JSON.stringify(found), encoding: 'utf8', timeout: 90_000 });
if (run.status === 0) console.log(`Saved to the app: ${names.join(', ')}`);
else { // say why, without ever repeating a value; still publish
  let why = `${run.stdout ?? ''}${run.stderr ?? ''}${run.error?.message ?? ''}`;
  for (const v of Object.values(found)) why = why.replaceAll(v, '[hidden]');
  console.log(`Could not save ${names.join(', ')} to the app:\n${why}`);
}
