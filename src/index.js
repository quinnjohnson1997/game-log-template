import { checkForUpdate, startUpdate, updateStatus, label as release, version } from './update.js';
import { coverLink, readPicture, readRoom, readSpines, savePicture, saveRoom, saveSpines } from './cave.js';
import { beatStatus, fillTimes } from './beat.js';
import { comingUp } from './match.js';
import { mend, mendOld } from './mend.js';
import { resting, rest, revOf } from './rev.js';
import { fromRadar, radar } from './radar.js';
import { fillScores, scoresLeft } from './scores.js';
import { fillPrices, prices } from './prices.js';
import { login, logoutCookie, signedIn } from './auth.js';
import { extraById } from './extras.js';
import { ensureSetup } from './setup.js';
import { backUp, backupDue, backupStatus, hasBackup } from './backup.js';
import { autoMatch, canReplaceArt, caseCover, details, fullPrice, hasIgdb, isTitled, playedBy, search, timeToBeat, titledArt } from './providers.js';

const STATUSES = ['backlog', 'playing', 'ongoing', 'finished', 'bounced', 'played'];
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

/* ---------- Checking what comes in ---------- */
const text = max => v => { if (v == null || v === '') return null; if (typeof v !== 'string' || v.length > max) throw 0; return v.trim() || null; };
const number = (min, max) => v => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) throw 0; return n; };
const date = v => { if (v == null || v === '') return null; if (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v))) throw 0; return v; };
const flag = v => (v ? 1 : 0);
const httpsUrl = v => { const u = text(2000)(v); if (u && !/^https:\/\/[^\s"'<>]+$/.test(u)) throw 0; return u; };
const FIELDS = {
  title: v => { const t = text(200)(v); if (!t) throw 0; return t; },
  lookup: text(200),
  status: v => { if (!STATUSES.includes(v)) throw 0; return v; },
  started: date, finished: date, precision: v => (['month', 'year'].includes(v) ? v : 'day'),
  start_year: v => { if (v == null || v === '') return null; if (!/^(19[89]|20\d)\d$/.test(v)) throw 0; return String(v); }, // when the day isn't known
  platform: v => { const p = text(30)(v); return { PS: 'PlayStation', Switch: 'Nintendo Switch' }[p] ?? p; }, price: number(0, 10000), rating: number(0, 10),
  metacritic: v => { const n = number(0, 100)(v); return n == null ? null : Math.round(n); },
  genres: v => { if (!Array.isArray(v) || v.length > 20 || v.some(g => typeof g !== 'string' || g.length > 40)) throw 0; return JSON.stringify([...new Set(v.map(g => g.trim()).filter(Boolean))]); },
  art_url: httpsUrl, hltb: number(0, 5000), hours: number(0, 50000),
  completed: flag, gamepass: flag, replay: flag, owned: flag, paused: flag, notes: text(20000),
};
function check(body) {
  const out = {};
  for (const [k, clean] of Object.entries(FIELDS)) if (k in body) {
    try { out[k] = clean(body[k]); } catch { throw new Bad(`Check the ${k.replace('_', ' ')} field.`); }
  }
  return out;
}

/* ---------- Database ---------- */
const row = r => r && { ...r, genres: JSON.parse(r.genres) };
async function get(env, id) {
  const r = row(await env.DB.prepare('SELECT * FROM entries WHERE id = ?').bind(id).first());
  if (!r) throw new Bad('That game isn’t in the log.', 404);
  return r;
}
async function update(env, id, fields) {
  const keys = Object.keys(fields); // names only ever come from FIELDS or applyMatch below
  if (keys.length) {
    await env.DB.prepare(`UPDATE entries SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .bind(...keys.map(k => fields[k]), id).run();
  }
  return get(env, id);
}

/** Write looked-up details. Automatic lookups only fill blanks, so your own edits stay. */
function applyMatch(entry, game, replace, guess) {
  const out = { match_state: guess && entry.match_state !== 'matched' ? 'review' : 'matched', rawg_id: game.rawg_id, rawg_slug: game.rawg_slug, steam_id: game.steam_id };
  const found = { art_url: game.art, metacritic: game.metacritic, metacritic_url: game.metacritic_url, released: game.released, genres: game.genres?.length ? JSON.stringify(game.genres) : null };
  for (const [k, v] of Object.entries(found)) {
    const empty = k === 'genres' ? !entry.genres.length : entry[k] == null;
    if (replace && k !== 'genres') out[k] = v; // a different game's art or score must not linger
    else if (v != null && (replace || empty || (k === 'art_url' && game.titled && canReplaceArt(entry.art_url)))) out[k] = v;
  }
  return out;
}

const now = () => new Date().toISOString();

/** Look a game up and save what's found. Shared by the app and the background job. */
async function lookUp(env, entry, picked) {
  let found;
  if (picked) { const game = picked.extra ? extraById(picked.extra) : await details(env, picked); if (!game) throw new Error('no details'); found = { game }; }
  else found = await autoMatch(env, entry);
  if (found.guess && entry.match_state === 'matched') found = { candidates: found.candidates }; // you settled this one, so only a sure match may add to it
  let looked = 1; // whether the search for titled art got an answer
  if (found.game && !found.game.extra && (found.game.steam_id || !comingUp(entry))) { // before release, a search by name alone may find the original of a remake
    try { const best = await titledArt({ names: [found.game.name], steam_id: found.game.steam_id, released: found.game.released }); if (best.art) found.game = { ...found.game, ...best, titled: true }; }
    catch (e) { looked = 0; console.error('titled art failed', entry.title, e?.message); }
  }
  const fields = found.game ? applyMatch(entry, found.game, !!picked, found.guess) : { match_state: entry.match_state === 'matched' ? 'matched' : 'review' };
  if (found.game && !found.guess && !comingUp(entry) && (picked || entry.hltb == null)) { // a bonus: never let it fail the lookup
    const hours = await timeToBeat(env, found.game.name, found.game.released ?? playedBy(entry)).catch(e => { console.error('time to beat failed', entry.title, e?.message); return null; });
    if (hours) fields.hltb = hours;
  }
  return { entry: await update(env, entry.id, { ...fields, art_pass: looked, checked_at: now() }), candidates: found.guess || !found.game ? found.candidates : undefined };
}

/** "None of these": take back whatever the wrong game brought in, and leave everything else. */
async function noMatch(env, entry) {
  const out = { match_state: 'matched', rawg_id: null, rawg_slug: null, steam_id: null, art_pass: 1, checked_at: now() };
  if (entry.rawg_id || entry.steam_id) {
    const wrong = [];
    if (entry.rawg_id) wrong.push(await details(env, { rawg_id: entry.rawg_id }));
    if (entry.steam_id) wrong.push(await details(env, { steam_id: entry.steam_id }));
    if (canReplaceArt(entry.art_url) || isTitled(entry.art_url)) out.art_url = null;
    for (const g of wrong.filter(Boolean)) {
      if (g.metacritic === entry.metacritic) out.metacritic = out.metacritic_url = null;
      if (g.released === entry.released) out.released = null;
      if (JSON.stringify(g.genres) === JSON.stringify(entry.genres)) out.genres = '[]';
    }
  }
  return update(env, entry.id, out);
}

/** Swap a plain screenshot for art with the title in it. Touches nothing else. */
async function upgradeArt(env, entry) {
  const best = canReplaceArt(entry.art_url) && (entry.steam_id || !comingUp(entry)) ? await titledArt({ names: [entry.lookup || entry.title, entry.rawg_slug?.replaceAll('-', ' ')], steam_id: entry.steam_id, released: entry.released }) : {};
  const next = await update(env, entry.id, { art_pass: 1, ...(best.art ? { art_url: best.art, steam_id: best.steam_id } : {}) });
  if (next.steam_id !== entry.steam_id) { const fix = await mend(env, next); if (fix) await update(env, entry.id, fix); } // Steam was found by title, so it may not be the game RAWG gave
}

/** Runs every minute, app open or not. Rests when there's nothing to do. Fills in new games, and now and then rechecks a few still missing art or a score. */
async function fillInBackground(env, hourly) {
  if (!env.APP_PASSWORD) return;
  await ensureSetup(env);
  await checkForUpdate(env).catch(e => console.error('update check failed', e?.message));
  const { rev, rest: quiet, woke } = await resting(env); if (quiet) return;
  let busy = false; env = { ...env, busy: () => { busy = true; } }; hourly ||= woke;
  await fillPrices(env).catch(e => console.error('prices failed', e?.message)); // one request a week for the whole backlog
  const batch = hasIgdb(env) ? 4 : 6; // keeps well inside the free plan's 50 requests a run
  let { results } = await env.DB.prepare("SELECT * FROM entries WHERE match_state = 'pending' ORDER BY checked_at, id LIMIT ?").bind(batch).all();
  if (!results.length && hourly) {
    const cutoff = new Date(Date.now() - 14 * 864e5).toISOString();
    ({ results } = await env.DB.prepare("SELECT * FROM entries WHERE match_state != 'pending' AND checked_at < ? AND (metacritic IS NULL OR art_url IS NULL) ORDER BY checked_at LIMIT ?").bind(cutoff, batch).all());
  }
  let work = lookUp;
  if (!results.length) { // games looked up before titled art came first
    ({ results } = await env.DB.prepare("SELECT * FROM entries WHERE match_state != 'pending' AND art_pass = 0 ORDER BY checked_at, id LIMIT ?").bind(batch).all());
    work = upgradeArt;
  }
  await fillScores(env, results.length ? 1 : 4);
  await fillTimes(env, results.length ? 3 : 5); // fewer when there's other work this minute
  if (!results.length) await mendOld(env, row, update).catch(e => console.error('recheck failed', e?.message));
  let down = 0;
  for (const entry of results.map(row)) {
    try { await work(env, entry); down = 0; }
    catch (e) {
      console.error('background lookup failed', entry.title, e?.message);
      await update(env, entry.id, { checked_at: now() }); // back of the queue
      if (++down >= 2) break; // the source is down; the next run tries again
    }
  }
  await rest(env, rev, busy || results.length > 0);
}

function csv(rows) {
  const cols = ['title', 'status', 'started', 'start_year', 'finished', 'precision', 'platform', 'price', 'rating', 'metacritic', 'genres', 'hours', 'hltb', 'completed', 'gamepass', 'replay', 'owned', 'paused', 'released', 'art_url', 'notes'];
  const cell = v => {
    let s = v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v);
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`; // never let a cell run as a formula
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return '\ufeff' + [cols, ...rows.map(r => cols.map(c => r[c]))].map(r => r.map(cell).join(',')).join('\r\n');
}

// a space or line break pasted along with a secret shouldn't lock you out
const clean = env => ({ ...env, APP_PASSWORD: env.APP_PASSWORD?.trim(), RAWG_KEY: env.RAWG_KEY?.trim(), BACKUP_TOKEN: env.BACKUP_TOKEN?.trim(), TWITCH_CLIENT_ID: env.TWITCH_CLIENT_ID?.trim(), TWITCH_CLIENT_SECRET: env.TWITCH_CLIENT_SECRET?.trim(), UPDATE_REPO: env.UPDATE_REPO?.trim(), UPDATE_TOKEN: env.UPDATE_TOKEN?.trim() });

async function runBackup(env) {
  const { results } = await env.DB.prepare('SELECT * FROM entries ORDER BY id').all();
  return backUp(env, results, csv(results.map(row)));
}

/* ---------- Routes ---------- */
async function api(req, env) {
  const url = new URL(req.url), path = url.pathname, method = req.method;
  if (method !== 'GET') { // only this site's own pages may change anything
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) throw new Bad('Not allowed from another site.', 403);
  }
  const body = async () => {
    if (!req.headers.get('content-type')?.startsWith('application/json')) throw new Bad('Send JSON.', 415);
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Bad('Send a JSON object.');
    return b;
  };

  if (env.APP_PASSWORD) await ensureSetup(env);
  if (path === '/api/login' && method === 'POST') {
    const r = await login(req, env, (await body()).password);
    return r.cookie ? json({ ok: true }, 200, { 'set-cookie': r.cookie }) : json({ error: r.error }, r.status);
  }
  if (path === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': logoutCookie(req) });
  if (!(await signedIn(req, env))) return json({ error: 'Sign in first.' }, 401);

  if (path === '/api/entries' && method === 'GET') {
    const tag = `W/"${[version, await revOf(env), +!!env.RAWG_KEY, +hasIgdb(env), +hasBackup(env), await updateStatus(env).then(u => u?.version ?? '')].join('-')}"`; // read before the log, so a change in between is picked up next time
    if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: { etag: tag, 'cache-control': 'no-store' } });
    const { results } = await env.DB.prepare('SELECT * FROM entries ORDER BY id').all();
    return json({ entries: results.map(row), rawg: !!env.RAWG_KEY, igdb: hasIgdb(env), beat: await beatStatus(env), version: release, scoresLeft: await scoresLeft(env), prices: await prices(env), update: await updateStatus(env), backup: await backupStatus(env) }, 200, { etag: tag });
  }
  if (path === '/api/version' && method === 'GET') return json({ version });
  if (path === '/api/update' && method === 'POST') { const wrong = await startUpdate(env); if (wrong) throw new Bad(wrong, 502); return json({ ok: true }); }
  if (path === '/api/radar' && method === 'GET') return json(await radar(env, url.searchParams.has('recent')));
  if (path === '/api/radar' && method === 'POST') {
    const { key, platform } = await body(), f = typeof key === 'string' ? await fromRadar(env, key, platform) : null; if (!f) throw new Bad('That game isn’t on the radar any more. Reload and try again.', 404);
    const keys = Object.keys(f), r = await env.DB.prepare(`INSERT INTO entries (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...keys.map(k => f[k])).run();
    return json(await get(env, r.meta.last_row_id), 201);
  }
  if (path === '/api/scores' && method === 'POST') return json({ found: await fillScores(env, 3), left: await scoresLeft(env) });
  if (path === '/api/times' && method === 'POST') { const found = await fillTimes(env, 4, 350); return json({ found, beat: await beatStatus(env) }); }
  if (path === '/api/backup' && method === 'POST') {
    if (!hasBackup(env)) throw new Bad('Backups aren’t set up yet.');
    return json(await runBackup(env));
  }
  if (path === '/api/entries' && method === 'POST') {
    const f = check(await body());
    if (!f.title || !f.status) throw new Bad('A game needs a title and a status.');
    f.source = 'app';
    const keys = Object.keys(f);
    const r = await env.DB.prepare(`INSERT INTO entries (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...keys.map(k => f[k])).run();
    return json(await get(env, r.meta.last_row_id), 201);
  }
  if (path === '/api/import' && method === 'POST') { // up to 100 games at once, in a single query
    const { stamp, part, entries } = await body(); if (!/^[a-z0-9]{6,12}$/.test(stamp ?? '') || !Number.isInteger(part) || part < 0 || part > 99 || !Array.isArray(entries) || !entries.length || entries.length > 100) throw new Bad('That list couldn’t be read.');
    const source = `import:${stamp}:${part}`, there = await env.DB.prepare('SELECT * FROM entries WHERE source = ?').bind(source).all(); if (there.results.length) return json({ entries: there.results.map(row) }); // sent again after a dropped connection
    const rows = entries.map(e => { let f; try { f = check(e ?? {}); } catch (x) { throw x instanceof Bad ? new Bad(`${String(e?.title ?? 'A game').slice(0, 80)}: ${x.message.charAt(0).toLowerCase()}${x.message.slice(1)}`) : x; } if (!f.title || !f.status) throw new Bad('Every game needs a title and a status.'); return { precision: 'day', genres: '[]', completed: 0, gamepass: 0, replay: 0, owned: 1, paused: 0, ...f, source }; });
    const cols = [...Object.keys(FIELDS), 'source'], { results } = await env.DB.prepare(`INSERT INTO entries (${cols.join(', ')}) SELECT ${cols.map(c => `json_extract(value, '$.${c}')`).join(', ')} FROM json_each(?) RETURNING *`).bind(JSON.stringify(rows)).all();
    return json({ entries: results.map(row) }, 201);
  }
  const taken = /^\/api\/import\/([a-z0-9]{6,12})$/.exec(path);
  if (taken && method === 'DELETE') { const { results } = await env.DB.prepare('DELETE FROM entries WHERE source GLOB ? RETURNING id').bind(`import:${taken[1]}:*`).all(); return json({ removed: results.length }); }
  if (path === '/api/cave' && method === 'GET') return json({ room: await readRoom(env), spines: await readSpines(env) });
  if (path === '/api/cave/spines' && method === 'POST') { if (!(await saveSpines(env, await body()))) throw new Bad('Those aren’t spine colours.'); return json({ ok: true }); }
  if (path === '/api/cave' && method === 'PUT') { if (!(await saveRoom(env, await body()))) throw new Bad('That room is too big to save.'); return json({ ok: true }); }
  const spot = /^\/api\/cave\/picture\/([1-9]\d?)$/.exec(path);
  if (spot && method === 'PUT') { if (!(await savePicture(env, spot[1], (await body()).data))) throw new Bad('Use a JPEG, PNG or WebP picture under 1 MB.'); return json({ ok: true }); }
  if (spot && method === 'GET') {
    const p = await readPicture(env, spot[1]); if (!p) return json({ error: 'No picture.' }, 404);
    return new Response(p.bytes, { headers: { 'content-type': p.type, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' } });
  }
  if (path === '/api/price' && method === 'GET') {
    const q = url.searchParams, id = q.get('steam_id'), name = (q.get('name') ?? '').trim().slice(0, 200);
    return json({ price: await fullPrice({ steam_id: /^\d{1,10}$/.test(id ?? '') ? Number(id) : null, name, released: q.get('released') }).catch(() => null) });
  }
  if (path === '/api/search' && method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    if (q.length < 2) return json({ results: [] });
    const { results, errors } = await search(env, q);
    if (!results.length && errors.length) return json({ error: 'The game databases aren’t answering right now.' }, 502);
    return json({ results });
  }
  if (path === '/api/move' && method === 'GET') { // everything, as one file the shared app can take in: games with what's been looked up, and the cave
    const { results } = await env.DB.prepare('SELECT * FROM entries ORDER BY id').all(), kept = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('cave', 'spines') OR key GLOB 'cave-pic-*' OR key GLOB 'beat-[0-9]*' OR key GLOB 'score-*'").all();
    return new Response(JSON.stringify({ app: 'game-log', version: 1, entries: results.map(row), settings: Object.fromEntries(kept.results.map(r => [r.key, r.value])) }), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="game-log-move.json"', 'cache-control': 'no-store' } });
  }
  if (path === '/api/export' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM entries ORDER BY COALESCE(started, finished) DESC, id').all();
    return new Response(csv(results.map(row)), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="game-log.csv"', 'cache-control': 'no-store' } });
  }

  const pic = /^\/api\/entries\/(\d+)\/(art|case)$/.exec(path); // a game's art from our own address, so the year in review and the 3D cave can draw it
  if (pic && method === 'GET') {
    const e = await get(env, pic[1]), find = Object.assign(g => caseCover(env, g, playedBy(g)), { with: hasIgdb(env) ? 'igdb' : '' });
    const art_url = pic[2] === 'art' ? e.art_url : await coverLink(env, e, find).catch(() => null);
    const r = art_url ? await fetch(art_url, { signal: AbortSignal.timeout(8000), headers: { accept: 'image/*' } }).catch(() => null) : null;
    const type = r?.headers.get('content-type')?.split(';')[0] ?? '';
    if (!r?.ok || !/^image\/(jpeg|png|webp|avif|gif)$/.test(type) || Number(r.headers.get('content-length')) > 1e7) return json({ error: 'No art.' }, 404);
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  const m = /^\/api\/entries\/(\d+)(\/match)?$/.exec(path);
  if (m && !m[2] && method === 'PATCH') { await get(env, m[1]); return json(await update(env, m[1], check(await body()))); }
  if (m && !m[2] && method === 'DELETE') { await env.DB.prepare('DELETE FROM entries WHERE id = ?').bind(m[1]).run(); return json({ ok: true }); }
  if (m?.[2] && method === 'POST') {
    const entry = await get(env, m[1]), pick = await body();
    if (pick.confirm) return json({ entry: await update(env, entry.id, { match_state: 'matched' }) });
    if (pick.none) {
      try { return json({ entry: await noMatch(env, entry) }); }
      catch (e) { console.error('undo failed', entry.title, e?.message); return json({ error: 'The game databases aren’t answering right now. Try again in a minute.' }, 502); }
    }
    if (pick.auto && entry.match_state !== 'pending') return json({ entry, already: true }); // the background job got there first
    const id = v => { if (v == null) return null; if (!Number.isInteger(v) || v < 1) throw new Bad('Bad game id.'); return v; };
    const chosen = { rawg_id: id(pick.rawg_id), steam_id: id(pick.steam_id) };
    if (extraById(pick.extra)) chosen.extra = pick.extra;
    const picked = chosen.rawg_id || chosen.steam_id || chosen.extra;
    try { return json(await lookUp(env, entry, picked ? chosen : null)); }
    catch (e) {
      console.error('lookup failed', entry.title, e?.message);
      return json({ error: 'The game databases aren’t answering right now. Your entry is saved, and the app will keep trying by itself.' }, 502);
    }
  }
  return json({ error: 'Not found.' }, 404);
}

export default {
  async scheduled(event, env) {
    env = clean(env);
    const minute = new Date(event.scheduledTime).getUTCMinutes();
    if (minute === 30 && env.APP_PASSWORD && hasBackup(env)) { // checked hourly, saved weekly; a failed one is tried again within the hour
      await ensureSetup(env);
      if (await backupDue(env)) { await runBackup(env); return; }
    }
    await fillInBackground(env, minute === 0);
  },
  async fetch(req, env) {
    env = clean(env);
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/models/') && !(await signedIn(req, env))) return json({ error: 'Sign in first.' }, 401); // the cave's 3D models are for whoever lives here
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env); } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e);
      if (/free tier|daily (row|read|write)|exceeded/i.test(String(e?.message))) return json({ error: 'Game Log has used up today’s free database allowance. It’s back at midnight UTC.', resting: true }, 503);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  },
};
