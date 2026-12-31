// Tells you when the shared template has a newer version than this copy, and starts the update from inside the app.
// "Update now" needs UPDATE_REPO (your copy, as owner/name) and UPDATE_TOKEN (a GitHub token that may run its Actions).
// Without them the notice links to GitHub instead.
import own from '../version.json' with { type: 'json' };

const FROM = 'quinnjohnson1997/game-log-template', HOUR = 3600e3;
const repo = env => (/^[\w.-]+\/[\w.-]+$/.test(env.UPDATE_REPO ?? '') ? env.UPDATE_REPO : null);
export const version = own.version, label = own.label; // version counts every release and is what updates compare; label is what people see

/** Once an hour, see which version the template is on. */
export async function checkForUpdate(env) {
  const kept = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key = 'latest'").first())?.value ?? 'null');
  if (kept && Date.now() - kept.at < HOUR) return;
  const r = await fetch(`https://raw.githubusercontent.com/${FROM}/main/version.json`, { signal: AbortSignal.timeout(8000) }).catch(() => null), v = r?.ok ? await r.json().catch(() => null) : null;
  const next = { at: Date.now(), version: Number.isInteger(v?.version) ? v.version : (kept?.version ?? 0), news: Array.isArray(v?.news) ? v.news.filter(n => typeof n === 'string').slice(0, 5).map(n => n.slice(0, 120)) : (kept?.news ?? []) };
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('latest', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(next)).run();
}
/** What to show, or null when this copy is up to date. */
export async function updateStatus(env) {
  const latest = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key = 'latest'").first())?.value ?? 'null');
  if (!latest || latest.version <= own.version) return null;
  return { version: latest.version, news: latest.news, button: !!(repo(env) && env.UPDATE_TOKEN), link: repo(env) ? `https://github.com/${repo(env)}/actions/workflows/update.yml` : `https://github.com/${FROM}#turn-on-updates` };
}
/** Start the "Update Game Log" workflow in this copy. Returns what went wrong, or null. */
export async function startUpdate(env) {
  if (!repo(env) || !env.UPDATE_TOKEN) return 'The update button isn’t set up yet.';
  const r = await fetch(`https://api.github.com/repos/${repo(env)}/actions/workflows/update.yml/dispatches`, {
    method: 'POST', body: JSON.stringify({ ref: 'main' }), signal: AbortSignal.timeout(10000),
    headers: { authorization: `Bearer ${env.UPDATE_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'game-log', 'x-github-api-version': '2022-11-28' },
  }).catch(() => null);
  if (r?.ok) return null;
  return !r ? 'GitHub isn’t answering. Try again in a minute.' : r.status === 401 ? 'GitHub didn’t accept the update token. It may have expired.' : r.status === 404 ? 'GitHub can’t find the updater. Check UPDATE_REPO, and that you’ve done “Turn on updates” in the README.' : r.status === 403 ? 'The update token isn’t allowed to run Actions on your copy.' : `GitHub answered ${r.status}. Try again in a minute.`;
}
