// A game's details can come from two places, RAWG and Steam. This makes sure both halves are the same game.
// Early lookups took "Resident Evil" for "Resident Evil Requiem", and Steam's art for the right one was added on top, leaving the 2002 release date.
import { similarity, CONFIDENT } from './match.js';
import { rawgById, steamById } from './providers.js';

const like = (e, name) => Math.max(similarity(e.title, name), e.lookup ? similarity(e.lookup, name) : 0);
/** Cheap first look, with no requests: RAWG's web name for the game isn't the game's name. Often harmless, as in "dispatch-2". */
const odd = e => { const slug = e.rawg_slug?.replaceAll('-', ' '); return !!(e.rawg_id && e.steam_id && slug) && Math.max(like(e, slug), like(e, slug.replace(/ (19|20)\d\d$/, ''))) < CONFIDENT; };

/** When Steam's half is this game and RAWG's is another, what to change. Null when they agree, or when neither is clearly right. */
export async function mend(env, e) {
  if (!odd(e)) return null;
  const rawg = await rawgById(env, e.rawg_id); if (!rawg || like(e, rawg.name) >= CONFIDENT) return null;
  const steam = await steamById(e.steam_id); if (!steam || like(e, steam.name) < CONFIDENT || similarity(rawg.name, steam.name) >= CONFIDENT) return null;
  const out = { rawg_id: null, rawg_slug: null };
  if (e.released === rawg.released) out.released = steam.released;
  if (steam.genres.length && JSON.stringify(e.genres) === JSON.stringify(rawg.genres)) out.genres = JSON.stringify(steam.genres);
  if (e.metacritic != null && e.metacritic === rawg.metacritic) Object.assign(out, { metacritic: steam.metacritic, metacritic_url: steam.metacritic_url });
  // a time to beat or a score that was looked up by the wrong date gets looked up again; one you typed stays
  const beat = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(`beat-${e.id}`).first(); if (beat?.value === 'found') out.hltb = null;
  await env.DB.prepare('DELETE FROM settings WHERE key IN (?, ?)').bind(`beat-${e.id}`, `score-${e.id}`).run();
  return out;
}
/** Goes through the log once, a few doubtful games a minute, and remembers how far it got. */
export async function mendOld(env, parse, update, most = 5) {
  const at = Number((await env.DB.prepare("SELECT value FROM settings WHERE key = 'mended'").first())?.value ?? 0);
  const { results } = await env.DB.prepare('SELECT * FROM entries WHERE id > ? ORDER BY id').bind(at).all(); if (!results.length) return;
  env.busy?.();
  let done = at, asked = 0;
  for (const e of results.map(parse)) {
    if (odd(e) && ++asked > most) break;
    try { const fix = await mend(env, e); if (fix) await update(env, e.id, fix); }
    catch (err) { console.error('recheck failed', e.title, err?.message); if (!/answered 40[04]/.test(err?.message)) break; } // the source is down: same place next time
    done = e.id;
  }
  if (done > at) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('mended', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(String(done)).run();
}
