// Keeps database reads down. A number, "rev", goes up whenever anything in the log changes, kept by the database itself so no write can miss it.
// The app sends the last one it saw and gets "nothing new" back for two reads. The background job rests until it moves.
const TOUCH = "UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'", QUIET = "('rev', 'idle', 'latest', 'setup')";
const TRIGGERS = [
  ...['INSERT', 'UPDATE', 'DELETE'].map(w => `CREATE TRIGGER IF NOT EXISTS rev_entries_${w.toLowerCase()} AFTER ${w} ON entries BEGIN ${TOUCH}; END`),
  `CREATE TRIGGER IF NOT EXISTS rev_settings_insert AFTER INSERT ON settings WHEN NEW.key NOT IN ${QUIET} BEGIN ${TOUCH}; END`,
  `CREATE TRIGGER IF NOT EXISTS rev_settings_update AFTER UPDATE ON settings WHEN NEW.key NOT IN ${QUIET} AND NEW.value IS NOT OLD.value BEGIN ${TOUCH}; END`,
  `CREATE TRIGGER IF NOT EXISTS rev_settings_delete AFTER DELETE ON settings WHEN OLD.key NOT IN ${QUIET} BEGIN ${TOUCH}; END`,
];
const set = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value).run();
export async function watchChanges(env) {
  await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('rev', '1')").run();
  for (const t of TRIGGERS) await env.DB.prepare(t).run();
}
/** Has this database had every setup step? One read, in place of running them all again each time the server wakes. */
export const setupDone = (env, version) => env.DB.prepare("SELECT value FROM settings WHERE key = 'setup'").first().then(r => r?.value === version, () => false);
export const markSetup = (env, version) => set(env, 'setup', version);

export const revOf = async env => (await env.DB.prepare("SELECT value FROM settings WHERE key = 'rev'").first())?.value ?? '0';
/** Whether the background job can skip this minute: it found nothing to do last time, and nothing has changed since. */
export async function resting(env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('rev', 'idle')").all(), of = Object.fromEntries(results.map(r => [r.key, r.value])), idle = JSON.parse(of.idle ?? 'null');
  const same = !!idle && idle.rev === of.rev; return { rev: of.rev, rest: same && now < idle.until, woke: same && now >= idle.until };
}
/** After a run that changed nothing: rest six hours, or fifteen minutes if there was work but a service didn't answer. */
export async function rest(env, before, busy, now = Date.now()) { if (await revOf(env) === before) await set(env, 'idle', JSON.stringify({ rev: before, until: now + (busy ? 15 * 60e3 : 6 * 3600e3) })); }
