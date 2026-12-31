// Fills in missing times to beat from IGDB, a few games a minute, backlog first. A game with no time is tried again each month.
// A time that's already there is never changed. Notes on progress are kept in the settings table.
import { hasIgdb, playedBy, timeToBeat } from './providers.js';

// a game with no time is noted as "none:" and when, and gets another try after a month
const TRIED = "EXISTS (SELECT 1 FROM settings WHERE key = 'beat-' || entries.id AND (value NOT LIKE 'none%' OR CAST(substr(value, 6) AS INTEGER) > (CAST(strftime('%s', 'now') AS INTEGER) - 2592000)))";
const TODO = `hltb IS NULL AND match_state != 'pending' AND (released IS NULL OR released <= date('now')) AND NOT ${TRIED}`;
const note = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value).run();

export async function beatStatus(env) {
  if (!hasIgdb(env)) return { on: false };
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM entries WHERE ${TODO}`).first();
  const { results } = await env.DB.prepare(`SELECT id FROM entries WHERE hltb IS NULL AND ${TRIED}`).all();
  return { on: true, left: n, none: results.map(r => r.id), error: (await env.DB.prepare("SELECT value FROM settings WHERE key = 'beat-error'").first())?.value || null };
}
/** Looks up the next few and returns the times found, by entry id. */
export async function fillTimes(env, most = 8, pause = 500) {
  const got = {}; if (!hasIgdb(env)) return got;
  const { results } = await env.DB.prepare(`SELECT * FROM entries WHERE ${TODO} ORDER BY status = 'backlog' DESC, COALESCE(started, finished) DESC, id LIMIT ?`).bind(most).all();
  if (results.length) env.busy?.();
  for (const e of results) {
    let hours = null;
    try { hours = await timeToBeat(env, e.lookup || e.title, e.released ?? playedBy(e)); }
    catch (err) {
      console.error('time to beat failed', e.title, err?.message);
      if (!/answered (400|404)/.test(err?.message) || /twitch/.test(err.message)) { // the service, not the game: keep its place in line and say why
        await note(env, 'beat-error', /id\.twitch\.tv answered 4|api\.igdb\.com answered 40[13]/.test(err?.message) ? 'Twitch didn’t accept the keys. Check the Client ID and Secret in Cloudflare.' : `IGDB isn’t answering (${String(err?.message).slice(0, 80)}). The app keeps trying.`);
        return got;
      } // otherwise IGDB can't read this one's name: move on
    }
    if (hours) got[e.id] = hours;
    if (hours) await env.DB.prepare("UPDATE entries SET hltb = ?, updated_at = datetime('now') WHERE id = ? AND hltb IS NULL").bind(hours, e.id).run();
    await note(env, `beat-${e.id}`, hours ? 'found' : `none:${Math.floor(Date.now() / 1000)}`);
    await new Promise(r => setTimeout(r, pause)); // IGDB allows four requests a second
  }
  if (results.length) await env.DB.prepare("DELETE FROM settings WHERE key = 'beat-error'").run();
  return got;
}
