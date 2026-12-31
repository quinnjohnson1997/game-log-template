import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetSetup, makeEnv, net, repo, seed, tick, worker } from './harness.js';
import { toSql } from '../scripts/restore.mjs';
import { similarity, CONFIDENT } from '../src/match.js';

async function client(extra) {
  const env = makeEnv(extra); let cookie = '';
  const call = async (path, method = 'GET', body, headers = {}) => {
    const r = await worker.fetch(new Request(`https://log.test/api/${path}`, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) }), env);
    return { status: r.status, headers: r.headers, data: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() };
  };
  const signIn = async () => { const r = await call('login', 'POST', { password: 'test-pass' }); cookie = r.headers.get('set-cookie').split(';')[0]; return r; };
  return { env, call, signIn, setCookie: c => { cookie = c; } };
}

test('nothing is readable or writable without the password', async () => {
  const c = await client();
  for (const [p, m, b] of [['entries', 'GET'], ['export', 'GET'], ['search?q=hades', 'GET'], ['entries', 'POST', { title: 'x', status: 'playing' }], ['entries/1', 'DELETE'], ['entries/1', 'PATCH', {}]]) assert.equal((await c.call(p, m, b)).status, 401, p);
  c.setCookie(`gl=${Date.now() + 1e9}.${'0'.repeat(64)}`); assert.equal((await c.call('entries')).status, 401);
  const r = await c.signIn(); assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax.*Secure/);
  assert.equal((await c.call('entries')).status, 200);
});
test('password guesses are limited, and a server with no password stays shut', async () => {
  const c = await client();
  for (let i = 0; i < 8; i++) assert.equal((await c.call('login', 'POST', { password: 'no' })).status, 401);
  assert.equal((await c.call('login', 'POST', { password: 'test-pass' })).status, 429);
  assert.equal((await (await client({ APP_PASSWORD: '' })).call('login', 'POST', { password: '' })).status, 503);
});
test('a stray space around the saved or typed password does not lock you out', async () => {
  const c = await client({ APP_PASSWORD: ' test-pass\n' });
  assert.equal((await c.call('login', 'POST', { password: 'test-pass ' })).status, 200);
  assert.equal((await c.call('login', 'POST', { password: 'Test-pass' })).status, 401);
  assert.equal((await (await client({ APP_PASSWORD: '  ' })).call('login', 'POST', { password: '' })).status, 503);
});
test('a new log starts empty', async () => {
  const c = await client(); await c.signIn(); assert.deepEqual((await c.call('entries')).data.entries, []);
  assert.equal((await c.call('export')).status, 200);
});
test('add a game: logged first, then art, genre and Metacritic', async () => {
  const c = await client(); await c.signIn();
  const e = (await c.call('entries', 'POST', { title: 'hades 2', status: 'playing', started: '2026-12-28', rating: 9 })).data;
  assert.equal(e.metacritic, null);
  const r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry;
  assert.equal(r.metacritic, 94); assert.deepEqual(r.genres, ['Action', 'RPG']); assert.match(r.art_url, /1145350.*capsule_616x353/); assert.equal(r.rating, 9); assert.equal(r.released, '2025-09-25');
});
test('unsure matches ask instead of guessing', async () => {
  const c = await client(); await c.signIn();
  const e = (await c.call('entries', 'POST', { title: 'Dead Space 4', status: 'backlog' })).data;
  const r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data;
  assert.equal(r.entry.match_state, 'review'); assert.equal(r.entry.art_url, null); assert.ok(r.candidates.length);
  assert.equal((await c.call(`entries/${e.id}/match`, 'POST', { steam_id: 1693980 })).data.entry.metacritic, 87);
});
test('console exclusives come from RAWG when its key is set', async () => {
  const c = await client({ RAWG_KEY: 'k' }); await c.signIn();
  const e = (await c.call('entries', 'POST', { title: 'Metroid: Dread', status: 'playing' })).data;
  const r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry;
  assert.equal(r.metacritic, 88); assert.equal(r.rawg_id, 1);
});
test('lookups never overwrite what you typed or imported', async () => {
  const c = await client(); await c.signIn();
  const e = (await c.call('entries', 'POST', { title: 'Hades II', status: 'finished', genres: ['Mine'], art_url: 'https://me.test/a.png', notes: 'n' })).data;
  const r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry;
  assert.deepEqual(r.genres, ['Mine']); assert.equal(r.art_url, 'https://me.test/a.png'); assert.equal(r.notes, 'n'); assert.equal(r.metacritic, 94);
});
test('a game missing from the databases is never quietly given a sibling’s art, and "None of these" sticks', async () => {
  const env = { RAWG_KEY: 'k' }, c = await client(env); await c.signIn();
  const e = (await c.call('entries', 'POST', { title: 'Picross S Zenith', status: 'playing', rating: 8, notes: 'n' })).data;
  const r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data;
  assert.equal(r.entry.match_state, 'review'); assert.ok(r.candidates.length);
  const n = (await c.call(`entries/${e.id}/match`, 'POST', { none: true })).data.entry;
  assert.deepEqual([n.match_state, n.art_url, n.metacritic, n.rawg_id, n.released, n.genres, n.rating, n.notes], ['matched', null, null, null, null, [], 8, 'n']);
  const again = (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry; assert.equal(again.art_url, null); assert.equal(again.metacritic, null); assert.equal(again.match_state, 'matched');
});
test('games added by hand are searchable', async () => {
  const env = { RAWG_KEY: 'k' }, c = await client(env); await c.signIn();
  for (const [q, name] of [['picross s climax', 'Picross S Climax'], ['Picross Capcom Classics', 'Picross S Capcom Classics Edition']]) assert.equal((await c.call(`search?q=${encodeURIComponent(q)}`)).data.results[0].name, name);
  const e = (await c.call('entries', 'POST', { title: 'picross capcom classics', status: 'playing' })).data, r = (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry;
  assert.equal(r.match_state, 'matched'); assert.match(r.art_url, /nintendo/); assert.deepEqual(r.genres, ['Puzzle']); assert.equal(r.metacritic, null);
  const o = (await c.call('entries', 'POST', { title: 'Other', status: 'playing' })).data; assert.match((await c.call(`entries/${o.id}/match`, 'POST', { extra: 'picross-s-climax' })).data.entry.art_url, /75795/);
});
test('an outage leaves the entry saved and ready to retry', async () => {
  const c = await client(); await c.signIn(); net.down = true;
  try {
    const e = (await c.call('entries', 'POST', { title: 'Hades II', status: 'playing' })).data;
    assert.equal((await c.call(`entries/${e.id}/match`, 'POST', {})).status, 502);
    assert.equal((await c.call('entries')).data.entries.find(x => x.id === e.id).match_state, 'pending');
  } finally { net.down = false; }
});
test('PS and Switch are spelled out', async () => {
  const c = await client(); await c.signIn();
  assert.equal((await c.call('entries', 'POST', { title: 'x', status: 'playing', platform: 'PS' })).data.platform, 'PlayStation');
  assert.equal((await c.call('entries', 'POST', { title: 'y', status: 'playing', platform: 'Switch' })).data.platform, 'Nintendo Switch');
});
test('art is served from our own address, signed in only, pictures only', async () => {
  const c = await client(); assert.equal((await c.call('entries/1/art')).status, 401); await c.signIn();
  const add = async art_url => (await c.call('entries', 'POST', { title: 'x', status: 'playing', art_url })).data.id;
  const ok = await c.call(`entries/${await add('https://pics.test/a.jpg')}/art`); assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.equal((await c.call(`entries/${await add('https://pics.test/a.svg')}/art`)).status, 404); assert.equal((await c.call(`entries/${await add(null)}/art`)).status, 404);
});
test('the weekly backup saves, skips when unchanged, reports trouble, and can rebuild the log', async () => {
  const keys = { BACKUP_REPO: 'me/backup', BACKUP_TOKEN: 'good' }, env = makeEnv({ ...keys }), one = async sql => env.DB.prepare(sql).first(), half = '2026-12-29T05:30:00Z';
  net.saves = 0; await seed(env); assert.equal(net.saves, 0);
  await env.DB.prepare("UPDATE entries SET notes = 'it''s “great”; é 🎮' WHERE id = 1").run();
  await tick(env, half); assert.equal(net.saves, 2);
  const before = (await env.DB.prepare('SELECT * FROM entries ORDER BY id').all()).results.map(r => ({ ...r }));
  await tick(env, half); assert.equal(net.saves, 2); // not due again yet
  const fresh = makeEnv(); await tick(fresh); for (const s of toSql(JSON.parse(repo['game-log.json']))) await fresh.DB.prepare(s).run();
  assert.deepEqual((await fresh.DB.prepare('SELECT * FROM entries ORDER BY id').all()).results.map(r => ({ ...r })), before);
  const c = await client({ BACKUP_REPO: 'me/backup', BACKUP_TOKEN: 'old' }); assert.equal((await c.call('backup', 'POST', {})).status, 401); await c.signIn(); await c.call('entries', 'POST', { title: 'x', status: 'playing' });
  assert.match((await c.call('backup', 'POST', {})).data.error, /expired/); assert.match((await c.call('entries')).data.backup.error, /expired/);
  const off = await client(); await off.signIn(); assert.equal((await off.call('entries')).data.backup.on, false); assert.equal((await off.call('backup', 'POST', {})).status, 400);
});
test('a game can be logged with just the year it was started', async () => {
  const c = await client(); await c.signIn();
  assert.equal((await c.call('entries', 'POST', { title: 'x', status: 'finished', start_year: '2024' })).data.start_year, '2024');
  assert.equal((await c.call('entries', 'POST', { title: 'x', status: 'finished', start_year: '24' })).status, 400);
});
test('bad input is refused', async () => {
  const c = await client(); await c.signIn();
  for (const b of [{ status: 'playing' }, { title: 'x', status: 'nope' }, { title: 'x', status: 'playing', rating: 11 }, { title: 'x', status: 'playing', art_url: 'javascript:alert(1)' }, { title: 'x', status: 'playing', started: '12/28/2026' }]) assert.equal((await c.call('entries', 'POST', b)).status, 400, JSON.stringify(b));
  assert.equal((await c.call('entries', 'POST', { title: 'x', status: 'playing' }, { origin: 'https://evil.test' })).status, 403);
  await c.call('entries', 'POST', { title: '=HYPERLINK("x")', status: 'playing' });
  assert.match((await c.call('export')).data, /'=HYPERLINK/);
});
test('an ongoing game can be paused and picked back up', async () => {
  const c = await client(); await c.signIn(); const e = (await c.call('entries', 'POST', { title: 'x', status: 'ongoing', paused: 1 })).data; assert.equal(e.paused, 1);
  const r = (await c.call(`entries/${e.id}`, 'PATCH', { paused: 0 })).data; assert.equal(r.paused, 0); assert.equal(r.status, 'ongoing');
});
test('time to beat comes from IGDB, fills blanks only, and never blocks a lookup', async () => {
  const keys = { TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 's' }, c = await client(keys); await c.signIn();
  const add = async (over = {}) => { const e = (await c.call('entries', 'POST', { title: 'Hades II', status: 'backlog', ...over })).data; return (await c.call(`entries/${e.id}/match`, 'POST', {})).data.entry; };
  assert.equal((await add()).hltb, 22); assert.equal((await add({ hltb: 40 })).hltb, 40);
  net.igdbDown = true; try { const r = await add(); assert.equal(r.hltb, null); assert.equal(r.metacritic, 94); } finally { net.igdbDown = false; }
  const off = await client(); await off.signIn(); const e = (await off.call('entries', 'POST', { title: 'Hades II', status: 'backlog' })).data;
  assert.equal((await off.call(`entries/${e.id}/match`, 'POST', {})).data.entry.hltb, null);
});
test('the background job works through the list, fills blanks and rechecks gaps', async () => {
  const env = makeEnv({ RAWG_KEY: 'k' }), all = async sql => (await env.DB.prepare(sql).all()).results;
  await seed(env); net.calls.length = 0; await tick(env);
  let done = await all("SELECT * FROM entries WHERE match_state != 'pending'");
  assert.equal(done.length, 6); assert.ok(net.calls.length <= 24); assert.ok(done.every(e => e.checked_at));
  const rating = (await all("SELECT rating FROM entries WHERE title = 'Hades 2'"))[0].rating;
  for (let i = 0; i < 5; i++) await tick(env);
  assert.equal((await all("SELECT id FROM entries WHERE match_state = 'pending'")).length, 0);
  const [hades] = await all("SELECT * FROM entries WHERE title = 'Hades 2'"); assert.equal(hades.metacritic, 94); assert.equal(hades.rating, rating); assert.ok(hades.art_url);
  net.calls.length = 0; await tick(env); assert.equal(net.calls.filter(u => !u.includes('wikipedia')).length, 0); // nothing left, nothing asked
  await env.DB.prepare("UPDATE entries SET checked_at = '2026-01-01', metacritic = NULL WHERE title = 'Hades 2'").run();
  await tick(env); assert.equal((await all("SELECT metacritic FROM entries WHERE title = 'Hades 2'"))[0].metacritic, null);
  for (let i = 0; i < 3; i++) await tick(env);
  await env.DB.prepare("UPDATE settings SET value = json_set(value, '$.until', 0) WHERE key = 'idle'").run(); // six hours later
  await tick(env); assert.equal((await all("SELECT metacritic FROM entries WHERE title = 'Hades 2'"))[0].metacritic, 94);
});
test('art with the title in it wins, screenshots get swapped once, and pasted links stay', async () => {
  const env = makeEnv(), one = async id => env.DB.prepare('SELECT * FROM entries WHERE id = ?').bind(id).first();
  await tick(env); const shot = 'https://media.rawg.io/shot.jpg';
  await env.DB.prepare("UPDATE entries SET match_state = 'matched', art_pass = 1").run();
  const add = async (title, art, released) => Number((await env.DB.prepare('INSERT INTO entries (title, status, art_url, released, metacritic, match_state) VALUES (?, ?, ?, ?, 50, ?)').bind(title, 'finished', art, released, 'matched').run()).meta.last_row_id);
  const steam = await add('Dead Space', shot, '2023-01-27'), first = await add('Dead Space', shot, '2008-10-14'), mine = await add('Hades II', 'https://me.test/a.png', null), none = await add('Metroid Dread', shot, null);
  await tick(env);
  assert.match((await one(steam)).art_url, /1693980.*capsule_616x353/); assert.match((await one(first)).art_url, /17470/);
  assert.equal((await one(steam)).metacritic, 50); assert.equal((await one(mine)).art_url, 'https://me.test/a.png'); assert.equal((await one(none)).art_url, shot);
  net.calls.length = 0; await tick(env); assert.equal(net.calls.filter(u => !u.includes('wikipedia')).length, 0);
});
test('an outage in the background keeps games in the queue', async () => {
  const env = makeEnv({ RAWG_KEY: 'k' }), total = await seed(env); net.down = true; try { await tick(env); } finally { net.down = false; }
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE match_state = 'pending'").first()).n; assert.equal(n, total);
  await tick(env); assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE match_state = 'pending'").first()).n, total - 6);
});
test('sequels do not match each other', () => {
  const sure = (a, b) => similarity(a, b) >= CONFIDENT;
  assert.ok(sure("Baldur's Gate III", "Baldur's Gate 3")); assert.ok(sure('Call of Duty: Black Ops 6', 'Call of Duty®: Black Ops 6')); assert.ok(sure('Hades', 'HADES™'));
  assert.ok(!sure('Hades', 'Hades II')); assert.ok(!sure('God of War Ragnarok', 'God of War')); assert.ok(!sure('Dead Space', 'Dead Space 3')); assert.ok(!sure('Resident Evil 5', 'Resident Evil 6')); assert.ok(!sure('Control', 'Control Ultimate Edition'));
});
test('missing times to beat are filled in the background once each, and yours are left alone', async () => {
  const c = await client({ TWITCH_CLIENT_ID: ' id ', TWITCH_CLIENT_SECRET: 's' }), env = c.env; await c.signIn(); assert.equal((await c.call('entries')).data.beat.on, true);
  const add = async (title, more) => (await c.call('entries', 'POST', { title, status: 'backlog', ...more })).data.id, hades = await add('Hades II'), mine = await add('Hades II', { hltb: 5 }), none = await add('Zzyzx Unheard Of');
  await env.DB.prepare("UPDATE entries SET match_state = CASE WHEN id IN (?, ?, ?) THEN 'matched' ELSE match_state END, art_pass = 1").bind(hades, mine, none).run(); await env.DB.prepare("UPDATE entries SET match_state = 'matched', hltb = 1 WHERE id NOT IN (?, ?, ?)").bind(hades, mine, none).run();
  net.igdbDown = true; await tick(env, '2026-12-29T05:02:00Z'); assert.match((await c.call('entries')).data.beat.error, /isn’t answering/); net.igdbDown = false;
  net.igdbBad = 'Zzyzx'; const now = (await c.call('times', 'POST', {})).data; net.igdbBad = null; assert.deepEqual(now, { found: { [hades]: 22 }, beat: { on: true, left: 0, none: [none], error: null } }); // one unreadable name doesn't hold up the rest
  const { entries, beat } = (await c.call('entries')).data, of = id => entries.find(e => e.id === id).hltb;
  assert.deepEqual([of(hades), of(mine), of(none)], [22, 5, null]); assert.deepEqual([beat.left, beat.error], [0, null]);
  await env.DB.prepare("UPDATE settings SET value = 'none:1' WHERE key = ?").bind(`beat-${none}`).run(); assert.equal((await c.call('entries')).data.beat.left, 1); await tick(env, '2026-12-29T05:04:00Z'); assert.equal((await c.call('entries')).data.beat.left, 0); // a month on, it's tried again
  net.calls.length = 0; await tick(env, '2026-12-29T05:04:00Z'); assert.equal(net.calls.filter(u => !u.includes('wikipedia')).length, 0);
});
test('backlog games get Steam’s regular price, never the sale price, and what you paid is not touched', async () => {
  const c = await client(), { env } = c; await c.signIn(); const ids = [];
  for (const [title, app] of [['On sale', 1145350], ['Not on sale', 1693980], ['Free', 570], ['Not sold', 999]]) { const { id } = (await c.call('entries', 'POST', { title, status: 'backlog' })).data; ids.push(id); await env.DB.prepare('UPDATE entries SET steam_id = ? WHERE id = ?').bind(app, id).run(); }
  await env.DB.prepare(`UPDATE entries SET status = 'played' WHERE status = 'backlog' AND id NOT IN (${ids.join()})`).run();
  await tick(env, '2026-12-29T05:02:00Z'); const { prices, entries } = (await c.call('entries')).data; assert.deepEqual(prices, { [ids[0]]: 38.99, [ids[1]]: 79.99, [ids[2]]: 0 }); assert.ok(ids.every(id => entries.find(e => e.id === id).price == null));
  const asks = () => net.calls.filter(u => u.includes('GetItems') && !decodeURIComponent(u).includes('include_assets')).length; net.calls.length = 0; await tick(env, '2026-12-29T05:03:00Z'); assert.equal(asks(), 0); // weekly
});
test('the add form can ask for a game’s full Steam price, by id or by name', async () => {
  const c = await client(); assert.equal((await c.call('price?name=Hades II')).status, 401); await c.signIn(); const price = async q => (await c.call(`price?${new URLSearchParams(q)}`)).data.price;
  assert.equal(await price({ steam_id: 1145350 }), 38.99); assert.equal(await price({ name: 'Hades II' }), 38.99); assert.equal(await price({ steam_id: 570 }), 0); assert.equal(await price({ steam_id: 47780 }), null); // US dollars: not used
  assert.equal(await price({ name: 'Zzyzx Unheard Of' }), null); assert.equal(await price({}), null);
});
test('a copy says when the template has moved on, and can start its own update', async () => {
  const later = { version: 999, news: ['New thing', 5] }, notice = async c => (await c.call('entries')).data.update; net.latest = later;
  const plain = await client(); await plain.signIn(); assert.equal(await notice(plain), null); await tick(plain.env, '2026-12-29T05:02:00Z');
  assert.deepEqual(await notice(plain), { version: 999, news: ['New thing'], button: false, link: 'https://github.com/quinnjohnson1997/game-log-template#turn-on-updates' }); assert.equal((await plain.call('update', 'POST', {})).status, 502);
  const c = await client({ UPDATE_REPO: 'pal/game-log', UPDATE_TOKEN: ' good ' }); assert.equal((await c.call('update', 'POST', {})).status, 401); await c.signIn(); await tick(c.env, '2026-12-29T05:02:00Z');
  assert.equal((await notice(c)).button, true); assert.equal((await c.call('update', 'POST', {})).status, 200); assert.equal(net.dispatched, '/repos/pal/game-log/actions/workflows/update.yml/dispatches');
  assert.ok(!JSON.stringify((await c.call('entries')).data).includes('good')); // the token never leaves the server
  const lost = await client({ UPDATE_REPO: 'pal/lost', UPDATE_TOKEN: 'good' }); await lost.signIn(); assert.match((await lost.call('update', 'POST', {})).data.error, /can’t find the updater/);
  net.latest = { version: 1 }; const now = await client(); await now.signIn(); await tick(now.env, '2026-12-29T05:02:00Z'); assert.equal(await notice(now), null); net.latest = null;
});
test('the 3D cave: its room and pictures are saved, private, and only pictures are accepted', async () => {
  const c = await client(); assert.equal((await c.call('cave')).status, 401); assert.equal((await c.call('cave/picture/1')).status, 401); await c.signIn();
  assert.equal((await c.call('cave')).data.room, null); const room = { sort: 'rating', sign: 'HI', consoles: {}, posters: { 0: { pic: 1 } }, cutouts: {} };
  assert.equal((await c.call('cave', 'PUT', room)).status, 200); assert.deepEqual((await c.call('cave')).data.room, room);
  assert.equal((await c.call('cave', 'PUT', { sign: 'x'.repeat(30000) })).status, 400);
  assert.equal((await c.call('cave/picture/1', 'PUT', { data: 'data:image/png;base64,iVBORw0KGgo=' })).status, 200); assert.equal((await c.call('cave/picture/1')).status, 200); assert.equal((await c.call('cave/picture/2')).status, 404);
  const patch = `ab1.${'A'.repeat(160)}`; assert.equal((await c.call('cave/spines', 'POST', { 5: patch, x: patch, 6: '<b>' })).status, 200); await c.call('cave/spines', 'POST', { 7: patch }); assert.deepEqual((await c.call('cave')).data.spines, { 5: patch, 7: patch }); assert.equal((await c.call('cave/spines', 'POST', { 6: 'no' })).status, 400);
  for (const data of ['data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'https://x.y/z.png', 7]) assert.equal((await c.call('cave/picture/1', 'PUT', { data })).status, 400);
});
test('cases get an upright cover: Steam first, IGDB for console games when it is on, looked up once', async () => {
  const c = await client({ TWITCH_CLIENT_ID: 'a', TWITCH_CLIENT_SECRET: 'b' }); assert.equal((await c.call('entries/1/case')).status, 401); await c.signIn();
  const add = async title => (await c.call('entries', 'POST', { title, status: 'finished', started: '2026-01-02' })).data.id, seen = part => net.calls.filter(u => u.includes(part)).length;
  const hades = await add('Hades II'), astro = await add('Astro Bot'), none = await add('Zzyzx Unheard Of'); await c.call(`entries/${hades}/match`, 'POST', {});
  net.calls.length = 0; assert.equal((await c.call(`entries/${hades}/case`)).status, 200); assert.equal(seen('/1145350/abc/library_600x900_2x.jpg'), 1);
  assert.equal((await c.call(`entries/${astro}/case`)).status, 200); assert.equal(seen('t_cover_big_2x/co8abc.jpg'), 1);
  assert.equal((await c.call(`entries/${none}/case`)).status, 404); net.calls.length = 0;
  for (const id of [hades, astro, none]) await c.call(`entries/${id}/case`); assert.equal(net.calls.length, 2); // only the pictures themselves
});
test('the 3D models are only served to someone signed in', async () => {
  const c = await client({ ASSETS: { fetch: async () => new Response('model') } }), ask = cookie => worker.fetch(new Request('https://log.test/models/ps5.glb', { headers: { cookie } }), c.env);
  assert.equal((await ask('')).status, 401); const cookie = (await c.signIn()).headers.get('set-cookie').split(';')[0]; assert.equal((await ask(cookie)).status, 200);
});
test('Metacritic scores in every shape Wikipedia writes them', async () => {
  const { readScores, pickScore } = await import('../src/scores.js');
  assert.deepEqual(readScores(' (PC) 83/100<ref name="a">{{cite web|title=x 99/100}}</ref><br />(PS5) 83/100<ref name="b" /><br>(XSXS) 82/100'), { PC: 83, PS5: 83, XSXS: 82 });
  assert.deepEqual(readScores("'''PC:''' 85/100 PS4: 82/100 PC (Ultimate Edition): 84/100 NS: 72/100"), { PC: 85, PS4: 82, NS: 72 }); assert.deepEqual(readScores('76/100'), { '': 76 }); assert.deepEqual(readScores('8/10, 4.5/5'), {});
  const s = { PC: 83, PS5: 84, XSXS: 82 }; assert.deepEqual([pickScore(s, 'Xbox'), pickScore(s, 'PlayStation'), pickScore(s, 'Nintendo Switch'), pickScore({ NS: 90 }, null), pickScore({}, 'PC')], [82, 84, 83, 90, null]);
});
test('missing scores come from Wikipedia, for the right game and console, and yours are left alone', async () => {
  const box = (year, mc) => `{{Infobox video game\n| title = x\n| released = {{ubl|24 September ${year}}}\n| genre = y\n}}\n== Reception ==\n{{Video game reviews\n| MC = ${mc}\n| IGN = 9/10\n}}`;
  net.wiki = { 'Control Resonant': { text: box(2026, '(PC) 83/100<br />(XSXS) 82/100') }, 'Dead Space (2008 video game)': { text: box(2008, '88/100') }, 'Dead Space (2023 video game)': { text: box(2023, 'PC: 87/100') }, 'Metroid Dread': { text: '{{Infobox video game\n| released = October 8, 2021\n}}\n{{Video game reviews\n| IGN = 9/10\n}}', html: '<td><a href="/wiki/Metacritic">Metacritic</a></td><td>88/100<sup>[1]</sup></td></tr>' } };
  const c = await client(), { env } = c; await c.signIn(); await env.DB.prepare('UPDATE entries SET metacritic = 1').run(); const ids = {};
  for (const [title, released, platform, metacritic] of [['Control Resonant', '2026-09-23', 'Xbox'], ['Dead Space', '2023-01-27', 'PC'], ['Metroid: Dread', '2021-10-08', 'Nintendo Switch'], ['Nobody Wrote This', '2025-01-01', 'PC'], ['Not Out Yet', '2099-01-01', 'PC'], ['Mine', '2020-01-01', 'PC', 55]]) {
    const { id } = (await c.call('entries', 'POST', { title, status: 'finished', platform, started: '2026-10-01', metacritic })).data; ids[title] = id; await env.DB.prepare("UPDATE entries SET released = ?, match_state = 'matched', art_pass = 1 WHERE id = ?").bind(released, id).run();
  }
  let r = { left: 1 }; for (let i = 0; i < 4 && r.left; i++) r = (await c.call('scores', 'POST', {})).data; assert.equal(r.left, 0);
  const { entries } = (await c.call('entries')).data, of = t => entries.find(e => e.id === ids[t]).metacritic; net.wiki = null;
  assert.deepEqual([of('Control Resonant'), of('Dead Space'), of('Metroid: Dread'), of('Nobody Wrote This'), of('Not Out Yet'), of('Mine')], [82, 87, 88, null, null, 55]);
});
test('release radar: IGDB when connected, RAWG otherwise, kept for a day, and games can be added', async () => {
  const day = n => Math.floor(Date.now() / 1000 / 86400) * 86400 + n * 86400, iso = n => new Date(day(n) * 1000).toISOString().slice(0, 10);
  net.soon = [{ id: 1, name: 'Judas', first_release_date: day(40), hypes: 90, cover: { image_id: 'co1' }, artworks: [{ image_id: 'ar1' }], genres: [{ name: 'Role-playing (RPG)' }, { name: 'Tactical' }], platforms: [{ name: 'PC (Microsoft Windows)' }, { name: 'Xbox Series X|S' }], release_dates: [{ date: day(40), human: 'Feb 07, 2027' }] },
    { id: 2, name: 'Someday', first_release_date: day(200), hypes: 5, platforms: [{ name: 'Nintendo Switch 2' }], release_dates: [{ date: day(200), human: 'Q3 2027' }] }, { id: 3, name: 'Phone Game', first_release_date: day(9), platforms: [{ name: 'iOS' }] }];
  net.soonRawg = [{ id: 7, name: 'From Rawg', released: iso(20), background_image: 'https://media.rawg.io/a.jpg', added: 12, genres: [{ name: 'Action' }], platforms: [{ platform: { name: 'PlayStation 5' } }] }];
  const c = await client({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 's', RAWG_KEY: 'k' }); assert.equal((await c.call('radar')).status, 401); await c.signIn();
  const old = (await c.call('entries', 'POST', { title: 'JUDAS', status: 'backlog' })).data.id; await c.env.DB.prepare('UPDATE entries SET released = ? WHERE id = ?').bind(iso(300), old).run();
  const { games } = (await c.call('radar')).data; assert.deepEqual(games.map(g => [g.name, g.exact, g.when, g.platforms, g.genres]), [['Judas', true, null, ['Xbox', 'PC'], ['RPG', 'Strategy']], ['Someday', false, 'Q3 2027', ['Nintendo Switch'], []]]);
  assert.equal((await c.call('entries')).data.entries.find(e => e.id === old).released, iso(40)); // a date that moved
  net.calls.length = 0; await c.call('radar'); assert.equal(net.calls.length, 0);
  const e = (await c.call('radar', 'POST', { key: 'i1', platform: 'PC' })).data; assert.deepEqual([e.title, e.status, e.owned, e.platform, e.released, e.genres, e.art_url, e.price], ['Judas', 'backlog', 0, 'PC', iso(40), ['RPG', 'Strategy'], 'https://images.igdb.com/igdb/image/upload/t_720p/ar1.jpg', null]);
  assert.equal((await c.call('radar', 'POST', { key: 'nope' })).status, 404); assert.equal((await c.call('radar', 'POST', {})).status, 404);
  const plain = await client({ RAWG_KEY: 'k' }); await plain.signIn(); assert.deepEqual((await plain.call('radar')).data.games.map(g => [g.name, g.platforms]), [['From Rawg', ['PlayStation']]]);
  net.soon = null; const down = await client({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 's', RAWG_KEY: 'k' }); await down.signIn(); assert.equal((await down.call('radar')).data.games[0].name, 'From Rawg');
  const none = await client(); await none.signIn(); assert.equal((await none.call('radar')).data.off, true); net.soonRawg = null;
});
test('a remake on its way doesn’t pick up the original’s details', async () => {
  const soon = new Date(Date.now() + 60 * 864e5), g = { name: 'Metroid Dread' }; net.soon = [{ id: 9, name: g.name, first_release_date: Math.floor(soon / 1000), hypes: 50, cover: { image_id: 'co9' }, genres: [{ name: 'Adventure' }], platforms: [{ name: 'PlayStation 5' }] }];
  const c = await client({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 's', RAWG_KEY: 'k' }); await c.signIn(); await c.call('radar');
  const added = (await c.call('radar', 'POST', { key: 'i9' })).data, { entry } = (await c.call(`entries/${added.id}/match`, 'POST', {})).data; net.soon = null;
  assert.deepEqual([entry.metacritic, entry.rawg_id, entry.hltb, entry.released, entry.match_state, entry.art_url], [null, null, null, soon.toISOString().slice(0, 10), 'matched', added.art_url]);
});
test('recent releases: the last three months, kept apart from what’s coming, and games can be added', async () => {
  const day = n => Math.floor(Date.now() / 1000) + n * 86400, on = [{ name: 'PlayStation 5' }];
  net.soon = [{ id: 21, name: 'Just Out', first_release_date: day(-10), hypes: 40, aggregated_rating: 84.6, aggregated_rating_count: 9, platforms: on }, { id: 22, name: 'One Review', first_release_date: day(-80), hypes: 9, aggregated_rating: 100, aggregated_rating_count: 1, platforms: on }, { id: 23, name: 'Old', first_release_date: day(-120), hypes: 99, platforms: on }, { id: 24, name: 'Coming', first_release_date: day(30), hypes: 9, platforms: on }];
  const c = await client({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 's' }); await c.signIn();
  assert.deepEqual((await c.call('radar?recent=1')).data.games.map(g => [g.name, g.critics]), [['Just Out', 85], ['One Review', null]]);
  assert.deepEqual((await c.call('radar')).data.games.map(g => g.name), ['Coming']); net.soon = null;
  const e = (await c.call('radar', 'POST', { key: 'i21' })).data; assert.deepEqual([e.title, e.status, e.platform, e.metacritic], ['Just Out', 'backlog', 'PlayStation', null]);
});
test('every look in the 3D cave has its materials, views and props', async () => {
  const { readFileSync, existsSync } = await import('node:fs'), code = readFileSync(new URL('../public/rooms.js', import.meta.url), 'utf8'), has = f => assert.ok(existsSync(new URL(`../public/rooms/${f}`, import.meta.url)), f);
  const maps = Object.fromEntries([.../const SCAN = \{(.*?)\};/s.exec(code)[1].matchAll(/(\w+): \[[\d.]+, '(\w*)'\]/g)].map(m => [m[1], m[2]])), needs = [...code.matchAll(/needs: \[(.*?)\]/g)].map(m => [...m[1].matchAll(/'([\w-]+)'/g)].map(x => x[1])); assert.equal(needs.length, 4);
  for (const n of new Set(needs.flat())) { has(`${n}.webp`); for (const k of maps[n] ?? '') has(`${n}-${k}.webp`); }
  for (const m of code.matchAll(/\bprop\('([\w-]+)'/g)) has(`${m[1]}.glb`);
  for (const [, id, body] of code.matchAll(/^  (\w+): \{\n    name: (.*?)^  \},$/gms)) for (const m of body.matchAll(/scan\('(\w+)'/g)) assert.ok(new RegExp(`needs: \\[[^\\]]*'${m[1]}'`).test(`name: ${body}`), `${id} uses ${m[1]}`);
});

test('importing: reads whatever a spreadsheet throws at it', async () => {
  const R = await import('../public/import-read.js'), go = (text, more = {}) => { const t = R.parse(text), fields = R.guess(t.columns).map(g => g.field), i = fields.indexOf('rating'); return { fields, ...R.build(t, { fields, of: i < 0 ? 10 : R.ratingScale(t.columns[i].values).of, noughts: true, order: 'mdy', ...more }) }; };
  const a = go('Game Name,Rating,Metacritic Rating,Start Date,End Date\nHades,9.5,93,01/12/2024,02/20/2024\n"Baldur\'s Gate 3",10,96,2024-03-01,\n,5,,,\nHades,9.5,93,01/12/2024,02/20/2024\nBad One,lots,200,soon,\n');
  assert.deepEqual(a.fields, ['title', 'rating', 'metacritic', 'started', 'finished']); assert.deepEqual([a.blank, a.twice, Object.keys(a.problems)], [1, 1, ['rating', 'metacritic', 'started']]);
  assert.deepEqual(a.games.map(({ row, ...g }) => g), [{ title: 'Hades', rating: 9.5, metacritic: 93, started: '2024-01-12', finished: '2024-02-20', place: null }, { title: 'Baldur\'s Gate 3', rating: 10, metacritic: 96, started: '2024-03-01', place: null }, { title: 'Bad One', place: null }]);
  assert.deepEqual(a.games.map(R.hint), ['finished', 'played', 'backlog']);
  const b = go('Title,Platform,Playing,Backlog,Replay,Retired,Completed,Main Story\nHades,PC,,,,,X,22:30:00\nGris,Nintendo Switch,,X,,,,4:00\nSkyrim,Wii U,,,X,X,,\n'); assert.deepEqual(b.games.map(g => [g.place, g.platform, g.hltb, g.replay]), [['finished', 'PC', 22.5, undefined], ['backlog', 'Nintendo Switch', 4, undefined], ['bounced', 'Wii U', undefined, 1]]);
  assert.deepEqual(go('Hades\nWarhammer 40,000: Space Marine 2\nCeleste\n').games.map(g => g.title), ['Hades', 'Warhammer 40,000: Space Marine 2', 'Celeste']);
  assert.deepEqual(go('Name;Status;Score\nHades;Beat;8,5\nCeleste;Dropped;9\n').games.map(g => [g.title, g.place, g.rating]), [['Hades', 'finished', 8.5], ['Celeste', 'bounced', 9]]);
  assert.deepEqual(['100%', 'Did not finish', 'Not started', 'On hold', 'Wishlist', 'Unfinished', 'zzz'].map(R.placeOf), ['full', 'bounced', 'backlog', 'paused', 'wishlist', 'bounced', null]);
  assert.deepEqual([['05/06/2023', '1/2/23'], ['13/06/2023'], ['06/13/2023'], ['2023-01-02']].map(R.dateOrder), ['ask', 'dmy', 'mdy', null]); assert.deepEqual([R.readDate('2023-02-30'), R.readDate('May 2023').precision, R.readDate('45000').date], [null, 'month', '2023-03-15']);
  assert.deepEqual([R.readRating('★★★★½'), R.readRating('4', 5), R.readRating('85', 100), R.readRating('0'), R.readRating('B+'), R.readRating('11')], [9, 8, 8.5, null, 8.5, null]); assert.throws(() => R.decode(new Uint8Array([0x50, 0x4b, 3, 4]).buffer), /Excel/); assert.throws(() => R.parse('  \n'), /nothing/);
  // the app's own download comes back as it was
  const c = await client(); await c.signIn(); await c.env.DB.prepare('DELETE FROM entries').run(); const full = { title: '=Odd, "Name"', status: 'finished', started: '2023-01-02', finished: '2023-02-03', platform: 'Xbox', price: 12.5, rating: 8.5, metacritic: 80, genres: ['RPG', 'Action'], hours: 10, hltb: 9, completed: 1, gamepass: 1, replay: 1, owned: 0, notes: 'two\nlines' }; await c.call('entries', 'POST', full); await c.call('entries', 'POST', { title: 'Live', status: 'ongoing', paused: 1, start_year: '2022', platform: 'PC' });
  const back = go((await c.call('export')).data).games.map(R.toEntry), { title, status, ...rest } = full; assert.deepEqual(back.map(e => e.title).sort(), ['=Odd, "Name"', 'Live']); const odd = back.find(e => e.title === title); for (const [k, v] of Object.entries({ status, ...rest })) assert.deepEqual(odd[k], v, k); assert.deepEqual([back.find(e => e.title === 'Live')].map(e => [e.status, e.paused, e.start_year]), [['ongoing', 1, '2022']]);
});
test('importing: saves a batch once, checks every game, and can be undone', async () => {
  const c = await client(); const send = (entries, part = 0, stamp = 'abc12345') => c.call('import', 'POST', { stamp, part, entries }); assert.equal((await send([{ title: 'A', status: 'played' }])).status, 401); await c.signIn(); await c.env.DB.prepare('DELETE FROM entries').run(); await c.call('entries', 'POST', { title: 'Mine', status: 'played' });
  const list = Array.from({ length: 100 }, (_, i) => ({ title: `Game ${i} "it's"`, status: i % 2 ? 'backlog' : 'finished', rating: i % 2 ? undefined : 8.5, genres: ['RPG'], platform: 'Wii U' })), one = await send(list); assert.equal(one.status, 201); assert.equal(one.data.entries.length, 100);
  const e = one.data.entries.find(x => x.title.startsWith('Game 0 ')); assert.deepEqual([e.title, e.status, e.rating, e.genres, e.platform, e.owned, e.precision, e.match_state, e.metacritic], ['Game 0 "it\'s"', 'finished', 8.5, ['RPG'], 'Wii U', 1, 'day', 'pending', null]);
  assert.equal((await send(list)).data.entries.length, 100); assert.equal((await c.call('entries')).data.entries.length, 101); // sent twice, saved once
  assert.match((await send([{ title: 'Ok', status: 'played' }, { title: 'Nope', status: 'played', rating: 50 }], 1)).data.error, /Nope: check the rating/); assert.equal((await send([{ title: 'x', status: 'played' }], 0, "a' OR 1")).status, 400); assert.equal((await send([], 2)).status, 400);
  assert.equal((await c.call('import/zzzzzzzz', 'DELETE')).data.removed, 0); assert.equal((await c.call('import/abc12345', 'DELETE')).data.removed, 100); assert.deepEqual((await c.call('entries')).data.entries.map(x => x.title), ['Mine']);
});

test('stats: holds up with any size of log, and every figure opens the games behind it', async () => {
  const { readFileSync } = await import('node:fs'), g = { window: {} }; new Function('window', readFileSync(new URL('../public/stats.js', import.meta.url), 'utf8'))(g.window);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], when = e => e.started ?? (e.start_year ? `${e.start_year}-00-00` : e.finished) ?? '', state = { entries: [], span: '' }; let shown = '';
  const H = { state, esc: v => String(v ?? '').replace(/</g, '&lt;'), plural: (n, one) => `${n} ${n === 1 ? one : `${one}s`}`, sum: (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0), rated: l => l.filter(e => e.rating != null), when, monthOf: e => (when(e) && e.precision !== 'year' ? +when(e).slice(5, 7) : 0), yearOf: e => when(e).slice(0, 4) || 'No date', order: when, money: n => `$${Math.round(n)}`, nice: x => x, label: e => e.status, MONTHS, LONG: MONTHS, nameKey: t => t.toLowerCase(), logged: () => state.entries.filter(e => e.status !== 'backlog'), today: () => '2026-12-31', costOf: e => e.price, scoreBox: r => `<b>${r ?? '–'}</b>`, show: h => { shown = h; }, bar: t => t, detail() {} };
  const S = g.window.gameStats(H), one = (i, x = {}) => ({ id: i, title: `Game ${i}<`, status: 'finished', started: `2025-0${i % 9 + 1}-1${i % 9}`, finished: `2025-0${i % 9 + 1}-2${i % 9}`, precision: 'day', platform: i % 2 ? 'PC' : 'Wii U', price: i % 3 ? 10 * i : 0, rating: 5 + i % 6, metacritic: 70 + i, genres: ['RPG', 'Action'].slice(i % 2), released: '2020-01-02', hltb: 5, hours: i, completed: i % 4 ? 0 : 1, gamepass: i % 2, replay: 0, owned: 1, paused: 0, notes: 'a b', ...x });
  const bare = i => ({ id: i, title: 'Bare', status: 'played', started: null, finished: null, precision: 'day', platform: null, price: null, rating: null, metacritic: null, genres: [], released: null, hltb: null, hours: null, notes: null });
  for (const list of [[], [bare(1)], [one(1)], [bare(1), one(2), one(3, { status: 'bounced', finished: null })], [one(1, { status: 'backlog' })], Array.from({ length: 24 }, (_, i) => one(i + 1, { status: ['finished', 'bounced', 'ongoing', 'backlog'][i % 4], started: i < 12 ? `2024-1${i % 3}-05` : `2026-02-1${i % 9}`, finished: null }))]) for (const span of ['', '2024', '2025', '2026', '1999']) {
    state.entries = list; state.span = span; const html = S.html('', ''); assert.doesNotMatch(html, /NaN|undefined|Infinity|\[object|Game \d+<(?!\/)/, `${list.length} ${span}`); const ids = [...html.matchAll(/data-proof="(\d+)"/g)].map(m => +m[1]); for (const i of ids) { shown = ''; S.open(i); assert.match(shown, /game/); assert.doesNotMatch(shown, /NaN|undefined|Infinity/); }
  }
  state.span = ''; const html = S.html('', ''), bar = /<span>finished, not bounced|<span>Games<\/span><b>(\d+)/.exec(html); assert.equal(bar[1], '18');
});

test('a game whose RAWG half is another game takes Steam’s details instead, once, and the rest are left alone', async () => {
  const c = await client({ RAWG_KEY: 'k' }); await c.signIn(); const db = c.env.DB, one = async id => (await c.call('entries')).data.entries.find(e => e.id === id), run = () => worker.scheduled({ scheduledTime: Date.UTC(2027, 0, 1, 0, 5) }, c.env);
  await db.prepare('DELETE FROM entries').run();
  const put = (id, title, rawg, slug, steam, released, more = {}) => { const e = { id, title, status: 'finished', started: '2026-03-22', precision: 'day', genres: '["Action"]', art_url: 'https://pics.test/a.jpg', metacritic: 88, rawg_id: rawg, rawg_slug: slug, steam_id: steam, released, match_state: 'matched', art_pass: 1, checked_at: new Date().toISOString(), ...more }; return db.prepare(`INSERT INTO entries (${Object.keys(e)}) VALUES (${Object.keys(e).map(() => '?')})`).bind(...Object.values(e)).run(); };
  await put(1, 'Resident Evil Requiem', 56183, 'resident-evil-2002', 3764200, '2002-03-22', { hltb: 12 }); await db.prepare("INSERT INTO settings (key, value) VALUES ('beat-1', 'found')").run();
  await put(2, 'Dispatch', 77, 'dispatch-2', 2592160, '2025-10-22', { hltb: 9 }); // an odd web name, but the right game
  await put(3, 'Resident Evil', 56183, 'resident-evil-2002', null, '2002-03-22'); await put(4, 'Resident Evil Requiem', 56183, 'resident-evil-2002', null, '2002-03-22', { art_pass: 0, art_url: null });
  net.down = true; await run(); net.down = false; assert.equal((await one(1)).released, '2002-03-22'); // an outage changes nothing, and it's tried again
  for (let i = 0; i < 3; i++) await run();
  const a = await one(1), steamDay = (await one(4)).released; assert.notEqual(steamDay, '2002-03-22'); assert.deepEqual([a.released, a.rawg_id, a.rawg_slug, a.steam_id, a.metacritic, a.hltb, a.title, a.started], [steamDay, null, null, 3764200, 88, null, 'Resident Evil Requiem', '2026-03-22']);
  const b = await one(2), d = await one(3); assert.deepEqual([b.released, b.rawg_id, b.hltb], ['2025-10-22', 77, 9]); assert.deepEqual([d.released, d.rawg_id], ['2002-03-22', 56183]);
  net.calls.length = 0; await run(); assert.equal(net.calls.filter(u => /56183|appdetails/.test(u)).length, 0); // done once
});

test('reads stay low: nothing new costs almost nothing, any change is noticed, and the background job rests', async () => {
  const c = await client(); await c.signIn(); const first = await c.call('entries'), tag = first.headers.get('etag'), again = () => c.call('entries', 'GET', null, { 'if-none-match': tag }); assert.ok(tag); assert.equal((await again()).status, 304);
  const db = c.env.DB, real = db.prepare; let asked = []; db.prepare = (sql, a) => { asked.push(sql); return real(sql, a); };
  await again(); assert.ok(!asked.some(q => /FROM entries/.test(q)), 'an unchanged log is never read');
  const g = (await c.call('entries', 'POST', { title: 'Brand New', status: 'playing' })).data; const now = await again(); assert.equal(now.status, 200); assert.ok(now.data.entries.some(e => e.id === g.id));
  await c.call(`entries/${g.id}`, 'DELETE'); const after = (await c.call('entries')).headers.get('etag'); assert.notEqual(after, now.headers.get('etag'));
  await db.prepare("UPDATE entries SET match_state = 'matched', art_pass = 1, checked_at = ?, metacritic = 80, art_url = 'https://pics.test/a.jpg'").bind(new Date().toISOString()).run();
  const run = () => worker.scheduled({ scheduledTime: Date.UTC(2027, 0, 1, 0, 5) }, c.env); for (let i = 0; i < 12; i++) await run();
  asked = []; await run(); assert.ok(asked.length <= 3 && !asked.some(q => /FROM entries/.test(q)), asked.join('\n')); // resting
  await c.call('entries', 'POST', { title: 'Hades II', status: 'playing' }); await run(); assert.equal((await c.call('entries')).data.entries.find(e => e.title === 'Hades II').match_state, 'matched'); // and up again at once
});

test('the moving file holds every game and the cave, and nothing private to this server', async () => {
  const c = await client(); assert.equal((await c.call('move')).status, 401); await c.signIn(); await c.call('cave', 'PUT', { theme: 'lodge', sign: 'HI' }); const r = await c.call('move'), n = (await c.call('entries')).data.entries.length;
  assert.equal(r.data.entries.length, n); assert.match(r.data.settings.cave, /lodge/); assert.ok(Object.keys(r.data.settings).every(k => /^(cave|spines|beat-\d+|score-\d+|cave-pic-\d+)$/.test(k)));
});
