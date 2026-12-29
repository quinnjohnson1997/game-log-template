// A weekly copy of the log in a private GitHub repo, kept apart from Cloudflare. GitHub keeps every past version.
// Needs BACKUP_TOKEN (a GitHub key that can write to that one repo). BACKUP_REPO is set in wrangler.jsonc.
export const WEEK = 7 * 864e5;
export const hasBackup = env => !!(env.BACKUP_TOKEN && /^[\w.-]+\/[\w.-]+$/.test(env.BACKUP_REPO ?? ''));

const read = async env => JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup'").first())?.value ?? '{}');
const write = (env, v) => env.DB.prepare("INSERT INTO settings (key, value) VALUES ('backup', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
/** For the app: is it on, when did it last work, and what went wrong if it didn't. */
export async function backupStatus(env) {
  if (!hasBackup(env)) return { on: false };
  const { at = null, error = null } = await read(env);
  return { on: true, at, error };
}
export const backupDue = async env => { const { at } = await read(env); return !at || Date.now() - Date.parse(at) >= WEEK; };

function why(status) {
  if (status === 401) return 'GitHub didn’t accept the backup key. It may have expired.';
  if (status === 403) return 'The backup key can’t write to the repo. It needs Contents set to Read and write.';
  if (status === 404) return 'GitHub can’t find the backup repo, or the key doesn’t cover it.';
  return `GitHub answered ${status}.`;
}
async function github(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${env.BACKUP_REPO}/${path}`, {
    ...init, signal: AbortSignal.timeout(15000),
    headers: { authorization: `Bearer ${env.BACKUP_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'game-log', 'x-github-api-version': '2022-11-28' },
  });
}
const base64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
/** The id GitHub gives a file's contents, so an unchanged file isn't saved again. */
async function gitId(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`), all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function putFile(env, name, text) {
  const bytes = new TextEncoder().encode(text), old = await github(env, `contents/${name}`);
  if (!old.ok && old.status !== 404) throw new Error(why(old.status));
  const sha = old.ok ? (await old.json()).sha : undefined; // 404 also means "no such file yet"
  if (sha === (await gitId(bytes))) return;
  const res = await github(env, `contents/${name}`, { method: 'PUT', body: JSON.stringify({ message: `Backup ${new Date().toISOString().slice(0, 10)}`, content: base64(bytes), sha }) });
  if (!res.ok) throw new Error(why(res.status));
}
/** Save both files. The JSON one holds every field and can rebuild the log; the CSV opens in any spreadsheet. */
export async function backUp(env, rows, csv) {
  const before = await read(env);
  try {
    if (!rows.length) throw new Error('The log is empty, so the last backup was left alone.');
    await putFile(env, 'game-log.json', `${JSON.stringify(rows, null, 1)}\n`);
    await putFile(env, 'game-log.csv', csv);
    await write(env, { at: new Date().toISOString() });
  } catch (e) {
    console.error('backup failed', e?.message);
    await write(env, { ...before, error: e?.name === 'TimeoutError' ? 'GitHub took too long to answer.' : e.message });
  }
  return backupStatus(env);
}
