// Game lookups. RAWG (free key) covers every console. Steam needs no key and fills gaps.
import { rank, similarity, CONFIDENT, sameEra } from './match.js';
import { extraByName, searchExtras } from './extras.js';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res.json();
}
const https = u => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const score = n => (Number(n) > 0 ? Math.round(Number(n)) : null);

/* ---------- RAWG ---------- */
const fromRawg = g => ({
  name: g.name, released: g.released ?? null, art: https(g.background_image), metacritic: score(g.metacritic),
  metacritic_url: https(g.metacritic_url), genres: (g.genres ?? []).map(x => x.name),
  platforms: (g.platforms ?? []).map(p => p.platform?.name).filter(Boolean),
  rawg_id: g.id, rawg_slug: g.slug, steam_id: null,
});
/** The most awaited games between two dates, for the release radar. */
export async function rawgUpcoming(env, from, to) {
  const out = []; for (const page of [1, 2, 3]) {
    const r = await getJson(`https://api.rawg.io/api/games?${new URLSearchParams({ key: env.RAWG_KEY, dates: `${from},${to}`, ordering: '-added', platforms: '4,7,18,1,187,186', page_size: 40, page })}`);
    out.push(...(r.results ?? []).filter(g => g.released).map(g => ({ ...fromRawg(g), id: g.id, tba: g.tba, added: g.added }))); if (!r.next) break;
  }
  return out;
}
async function rawgSearch(env, q) {
  if (!env.RAWG_KEY) return [];
  const p = new URLSearchParams({ key: env.RAWG_KEY, search: q, page_size: '8' });
  return ((await getJson(`https://api.rawg.io/api/games?${p}`)).results ?? []).map(fromRawg);
}
export async function rawgById(env, id) {
  if (!env.RAWG_KEY) return null;
  return fromRawg(await getJson(`https://api.rawg.io/api/games/${id}?${new URLSearchParams({ key: env.RAWG_KEY })}`));
}

/* ---------- Steam ---------- */
const EXTRAS = /\b(soundtrack|ost|demo|artbook|art book|skin|bundle|pack|toolkit|playtest)\b/i;
async function steamSearch(q) {
  const p = new URLSearchParams({ term: q, cc: 'ca', l: 'english' });
  return ((await getJson(`https://store.steampowered.com/api/storesearch/?${p}`)).items ?? [])
    .filter(g => g.type === 'app' && (EXTRAS.test(q) || !EXTRAS.test(g.name)))
    .map(g => ({
      name: g.name.replace(/[™®©]/g, ''), released: null, art: https(g.tiny_image), metacritic: score(g.metascore),
      metacritic_url: null, genres: [], platforms: ['PC'], rawg_id: null, rawg_slug: null, steam_id: g.id,
    }));
}
export function steamDate(text) { // "25 Sep, 2025" or "Sep 25, 2025"
  const m = /(?:(\d{1,2}) ([A-Z][a-z]{2})|([A-Z][a-z]{2}) (\d{1,2})),? (\d{4})/.exec(text ?? '');
  if (!m) return null;
  const month = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2] ?? m[3]) / 3 + 1;
  return month >= 1 ? `${m[5]}-${String(month).padStart(2, '0')}-${(m[1] ?? m[4]).padStart(2, '0')}` : null;
}
export async function steamById(id) {
  const p = new URLSearchParams({ appids: id, cc: 'ca', l: 'english', filters: 'basic,genres,metacritic,release_date' });
  const entry = (await getJson(`https://store.steampowered.com/api/appdetails?${p}`))?.[id];
  if (!entry?.success) return null;
  const d = entry.data;
  return {
    name: d.name.replace(/[™®©]/g, ''), released: steamDate(d.release_date?.date), art: https(d.header_image),
    metacritic: score(d.metacritic?.score), metacritic_url: https(d.metacritic?.url),
    genres: (d.genres ?? []).map(g => g.description).filter(g => g !== 'Free To Play'),
    platforms: ['PC'], rawg_id: null, rawg_slug: null, steam_id: d.steam_appid,
  };
}

/* Steam's "main capsule" must carry the game's logo, and at 616x353 it is exactly the shape of a case.
   RAWG's pictures are often plain screenshots, so this is the first choice for every game Steam sells. */
const CAPSULE = /\/capsule_616x353/;
const LOOKED_UP = /^https:\/\/(media\.rawg\.io|images\.igdb\.com|[a-z0-9.-]+\.steamstatic\.com)\//;
export const isTitled = u => CAPSULE.test(u ?? '');
export const canReplaceArt = u => u == null || (LOOKED_UP.test(u) && !isTitled(u)); // a link you pasted is yours
const steamFile = (a, file) => https(`https://shared.akamai.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', () => file)}`);
async function steamAssets(id) {
  const ask = { ids: [{ appid: Number(id) }], context: { language: 'english', country_code: 'CA' }, data_request: { include_assets: true } };
  const item = (await getJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?${new URLSearchParams({ input_json: JSON.stringify(ask) })}`)).response?.store_items?.[0];
  return item?.assets?.asset_url_format ? item.assets : null;
}
async function capsule(id) {
  const a = await steamAssets(id);
  if (!a || !CAPSULE.test(`/${a.main_capsule?.split('/').pop()}`)) return null;
  return steamFile(a, a.main_capsule);
}
/** Regular Canadian prices in cents, by Steam id. 0 is free to play; games Steam isn't selling are left out. */
export async function listPrices(ids) {
  const ask = { ids: ids.map(appid => ({ appid: Number(appid) })), context: { language: 'english', country_code: 'CA' }, data_request: {} };
  const items = (await getJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?${new URLSearchParams({ input_json: JSON.stringify(ask) })}`)).response?.store_items ?? [];
  const cad = o => /^\s*(C|CA|CDN)\s?\$/.test(o?.formatted_final_price ?? ''); // Steam writes Canadian prices as "C$ 38.99". Anything else is dropped, never guessed at.
  const price = ({ is_free, best_purchase_option: o }) => (is_free ? 0 : !cad(o) ? NaN : Number(o?.original_price_in_cents ?? o?.final_price_in_cents ?? NaN)); // the original price is only there during a sale
  return new Map(items.map(i => [i.appid, price(i)]).filter(([, c]) => Number.isFinite(c)));
}
/** The same game on Steam. Where Steam sells the original beside a remake it adds the year to the name: "Dead Space (2008)". */
async function onSteam(name, released) {
  const found = rank(name, await steamSearch(name)).filter(g => g.score >= CONFIDENT);
  const year = released?.slice(0, 4);
  return found.find(g => g.score === found[0].score && year && g.name.includes(`(${year})`)) ?? found.find(g => !/\((19|20)\d\d\)/.test(g.name)) ?? found[0] ?? null;
}
/** Steam's regular price in dollars for one game, by id or by name. Null when Steam doesn't sell it or isn't sure which game it is. */
export async function fullPrice({ steam_id, name, released }) {
  const id = steam_id ?? (name ? (await onSteam(name, released))?.steam_id : null), cents = id ? (await listPrices([id])).get(Number(id)) : null;
  return cents == null ? null : cents / 100;
}
/** Key art with the title in it, or {} when Steam doesn't sell the game. Tries each name in turn. */
export async function titledArt({ names, steam_id, released }) {
  let id = steam_id;
  for (const name of new Set(names.filter(Boolean))) { if (id) break; id = (await onSteam(name, released))?.steam_id; }
  const art = id ? await capsule(id) : null;
  return art ? { art, steam_id: id } : {};
}

/* ---------- Combined ---------- */
function combine(a, b) { // a wins, b fills gaps
  if (!a || !b) return a ?? b;
  const out = { ...a };
  for (const k of Object.keys(b)) if (out[k] == null || (Array.isArray(out[k]) && !out[k].length)) out[k] = b[k];
  return out;
}

/** Search both sources and fold the same game into one result. */
export async function search(env, q, before) {
  const settled = await Promise.allSettled([rawgSearch(env, q), steamSearch(q)]);
  const [rawg, steam] = settled.map(s => (s.status === 'fulfilled' ? s.value : []));
  const errors = settled.filter(s => s.status === 'rejected').map(s => String(s.reason?.message ?? s.reason));
  const all = [...rawg];
  for (const s of steam) {
    const i = all.findIndex(r => r.rawg_id && !r.steam_id && similarity(r.name, s.name) === 1);
    if (i >= 0) all[i] = combine(all[i], s); else all.push(s);
  }
  const extras = searchExtras(q), found = rank(q, all, before);
  return { results: [...extras, ...found].sort((a, b) => b.score - a.score).slice(0, 8), errors };
}

/** Full details for a chosen game. Asks Steam only for what RAWG lacks. */
export async function details(env, { rawg_id, steam_id }) {
  let game = null, error = null;
  if (rawg_id) try { game = await rawgById(env, rawg_id); } catch (e) { error = e; }
  if (steam_id && (!game || !game.metacritic || !game.art || !game.genres.length)) {
    try { game = combine(game, await steamById(steam_id)); } catch (e) { error = e; }
  }
  if (!game && error) throw error;
  return game;
}

/** Latest day the game could have been played, so remakes that came later don't match. */
export function playedBy(e) {
  const d = e.finished ?? e.started;
  return d && e.precision === 'year' ? `${d.slice(0, 4)}-12-31` : d;
}

const complete = g => !!(g && g.art && g.metacritic && g.genres.length);
export const GUESS = 0.6;

/** Automatic lookup. RAWG first, Steam only for what's missing.
    Returns {game} when sure, {game, guess, candidates} for a best guess, {candidates} when nothing is close. */
export async function autoMatch(env, entry) {
  const query = entry.lookup || entry.title, before = playedBy(entry), errors = [], seen = [], fits = g => sameEra(entry.released, g?.released);
  const extra = extraByName(query); if (extra && !entry.rawg_id && !entry.steam_id) return { game: extra };
  const attempt = async work => { try { return await work(); } catch (e) { errors.push(String(e?.message ?? e)); return null; } };
  let game = entry.rawg_id || entry.steam_id ? await attempt(() => details(env, entry)) : null;
  if (complete(game)) return { game };

  if (!entry.rawg_id) {
    const found = rank(query, (await attempt(() => rawgSearch(env, query))) ?? [], before).filter(fits);
    if (found[0]?.score >= CONFIDENT) game = combine(game, found[0]);
    seen.push(...found);
  }
  if (!complete(game) && !game?.steam_id) {
    const found = rank(query, (await attempt(() => steamSearch(query))) ?? [], before);
    const full = found[0]?.score >= CONFIDENT ? combine(await attempt(() => details(env, found[0])), found[0]) : null;
    if (full && fits(full)) game = combine(game, full);
    if (!full || fits(full)) seen.push(...found);
  }
  if (game) return { game };
  if (errors.length) throw new Error(errors.join('; ')); // a source was down, so try again later rather than guess
  const candidates = rank(query, seen, before).slice(0, 8), best = candidates[0];
  if (best?.score >= GUESS) return { game: combine(await attempt(() => details(env, best)), best), guess: true, candidates };
  return { candidates };
}

/** The upright cover for the front of a case, for the 3D cave. Steam's library cover, or IGDB's when Twitch keys are set. RAWG has none. Null when nobody does. */
export async function caseCover(env, { title, lookup, steam_id, released }, before) {
  const upright = async id => { const a = await steamAssets(id), file = a && (a.library_capsule_2x || a.library_capsule || a.hero_capsule); return file ? steamFile(a, file) : null; };
  const found = steam_id ? await upright(steam_id) : null; if (found) return found;
  if (hasIgdb(env)) {
    const list = await igdb(env, 'games', `search "${title.replace(/["\\\n]/g, ' ')}"; fields name,first_release_date,cover.image_id; where cover != null; limit 10;`);
    const best = rank(title, list.map(g => ({ image: g.cover?.image_id, name: g.name, released: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : null })), before)[0];
    if (best?.score >= CONFIDENT && /^\w+$/.test(best.image ?? '')) return `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${best.image}.jpg`;
  }
  if (steam_id) return null;
  for (const name of new Set([lookup, title].filter(Boolean))) { const g = await onSteam(name, released); if (g) return upright(g.steam_id); }
  return null;
}

/* ---------- IGDB: time to beat ----------
   HowLongToBeat has no public API. IGDB publishes the same kind of averages and is free for
   non-commercial use, with a Twitch app's id and secret. */
let token = null; // { value, until }
async function igdbToken(env) {
  if (token && token.until > Date.now()) return token.value;
  const body = new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID, client_secret: env.TWITCH_CLIENT_SECRET, grant_type: 'client_credentials' });
  const res = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`id.twitch.tv answered ${res.status}`);
  const t = await res.json();
  token = { value: t.access_token, until: Date.now() + (t.expires_in - 300) * 1000 };
  return token.value;
}
export async function igdb(env, path, body) {
  const res = await fetch(`https://api.igdb.com/v4/${path}`, {
    method: 'POST', body, signal: AbortSignal.timeout(8000),
    headers: { 'client-id': env.TWITCH_CLIENT_ID, authorization: `Bearer ${await igdbToken(env)}`, accept: 'application/json' },
  });
  if (res.status === 401) token = null; // fetch a fresh one next time
  if (!res.ok) throw new Error(`api.igdb.com answered ${res.status}`);
  return res.json();
}
export const hasIgdb = env => !!(env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET);

/** Hours to reach the credits, or null when IGDB is off, unsure of the game or has no times for it. */
export async function timeToBeat(env, name, before) {
  if (!hasIgdb(env)) return null;
  const found = await igdb(env, 'games', `search "${name.replace(/["\\\n]/g, ' ')}"; fields name,first_release_date; where version_parent = null; limit 10;`);
  const best = rank(name, found.map(g => ({ id: g.id, name: g.name, released: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : null })), before)[0];
  if (!best || best.score < CONFIDENT) return null;
  const [t] = await igdb(env, 'game_time_to_beats', `fields hastily,normally; where game_id = ${Number(best.id)};`);
  const seconds = t?.hastily || t?.normally;
  return seconds ? Math.round(seconds / 1800) / 2 : null;
}
