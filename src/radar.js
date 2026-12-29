// Release radar: the most awaited games of the next twelve months. From IGDB when it's connected, otherwise RAWG.
// Kept for a day in the settings table, so opening it is quick and the sources are asked rarely.
import { tokens } from './match.js';
import { hasIgdb, igdb, rawgUpcoming } from './providers.js';

const DAY = 864e5, GENRE = { 'Role-playing (RPG)': 'RPG', Platform: 'Platformer', Simulator: 'Simulation', Sport: 'Sports', 'Real Time Strategy (RTS)': 'Strategy', 'Turn-based strategy (TBS)': 'Strategy', Tactical: 'Strategy', "Hack and slash/Beat 'em up": 'Action', 'Card & Board Game': 'Card', 'Point-and-click': 'Adventure', 'Visual Novel': 'Adventure' };
const FAMILY = [['Xbox', /xbox/i], ['PlayStation', /playstation|^ps\d/i], ['Nintendo Switch', /switch/i], ['PC', /\bpc\b|windows/i]];
const consoles = names => FAMILY.filter(([, re]) => names.some(n => re.test(n))).map(([k]) => k);
const picture = (id, size) => (/^\w+$/.test(id ?? '') ? `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg` : null);
const iso = s => new Date(s * 1000).toISOString().slice(0, 10);
const unique = list => [...new Set(list)];

async function fromIgdb(env, now) {
  const from = Math.floor(now / 1000), to = from + 366 * 86400;
  const list = await igdb(env, 'games', `fields name,first_release_date,hypes,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,platforms.name,release_dates.human,release_dates.date; where first_release_date > ${from} & first_release_date < ${to} & hypes > 2 & version_parent = null & platforms = (6,48,49,130,167,169,508); sort hypes desc; limit 200;`);
  return list.map(g => {
    const human = (g.release_dates ?? []).find(r => r.date === g.first_release_date)?.human ?? '', dated = !human || /\d{1,2},\s*\d{4}/.test(human);
    return { key: `i${g.id}`, name: g.name, date: iso(g.first_release_date), exact: dated, when: dated ? null : human, cover: picture(g.cover?.image_id, 't_cover_big'), wide: picture(g.artworks?.[0]?.image_id ?? g.screenshots?.[0]?.image_id, 't_720p'), genres: unique((g.genres ?? []).map(x => GENRE[x.name] ?? x.name)).slice(0, 4), platforms: consoles((g.platforms ?? []).map(p => p.name)), awaited: g.hypes ?? 0 };
  });
}
async function fromRawg(env, now) {
  const day = n => new Date(now + n * DAY).toISOString().slice(0, 10), list = await rawgUpcoming(env, day(1), day(365));
  // publishers without a date get the last day of a month, quarter or year
  return list.map(g => { const exact = !g.tba && !/-(12-31|06-30|03-31|09-30)$/.test(g.released); return { key: `r${g.id}`, name: g.name, date: g.released, exact, when: exact ? null : 'Date to be confirmed', cover: null, wide: g.art, genres: g.genres.slice(0, 4), platforms: consoles(g.platforms), awaited: g.added ?? 0 }; });
}
const load = async env => JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key = 'radar'").first())?.value ?? 'null');

/** The list, at most a day old. An old one is better than none when the sources are down. */
export async function radar(env, now = Date.now()) {
  const kept = await load(env); if (kept && now - kept.at < DAY && kept.igdb === hasIgdb(env)) return kept;
  let games = null;
  if (hasIgdb(env)) games = await fromIgdb(env, now).catch(e => { console.error('radar: IGDB', e?.message); return null; });
  if (!games?.length && env.RAWG_KEY) games = await fromRawg(env, now).catch(e => { console.error('radar: RAWG', e?.message); return null; });
  if (!games?.length) return kept ?? { at: 0, games: [], off: !hasIgdb(env) && !env.RAWG_KEY };
  const fresh = { at: now, igdb: hasIgdb(env), games: games.filter(g => g.name && g.date && g.platforms.length) };
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('radar', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(fresh)).run();
  await moveDates(env, fresh.games, now); return fresh;
}
/** Release dates slip. Keep the ones on unreleased backlog games current. */
async function moveDates(env, games, now) {
  const today = new Date(now).toISOString().slice(0, 10), name = t => tokens(t).join(''), dates = new Map(games.map(g => [name(g.name), g.date]));
  const { results } = await env.DB.prepare("SELECT id, title, released FROM entries WHERE status = 'backlog' AND released > ?").bind(today).all();
  for (const e of results) { const d = dates.get(name(e.title)); if (d && d !== e.released) await env.DB.prepare('UPDATE entries SET released = ? WHERE id = ?').bind(d, e.id).run(); }
}
/** The row to add for a game on the radar, or null when it isn't on it. */
export async function fromRadar(env, key, platform) {
  const g = (await load(env))?.games.find(x => x.key === key); if (!g) return null;
  return { title: g.name.slice(0, 200), status: 'backlog', owned: 0, source: 'radar', platform: g.platforms.includes(platform) ? platform : g.platforms[0], released: g.date, genres: JSON.stringify(g.genres), art_url: g.wide ?? g.cover, match_state: 'matched', checked_at: new Date().toISOString() };
}
