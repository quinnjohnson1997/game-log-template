// Runs the real server code in Node with an in-memory database and canned game lookups.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
// Cloudflare imports .sql files as text; teach Node to do the same
registerHooks({ load: (url, ctx, next) => (url.endsWith('.sql') ? { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), 'utf8'))}` } : next(url, ctx)) });
const { default: worker } = await import('../src/index.js');
const { forgetSetup } = await import('../src/setup.js');

const S = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
const app = (id, name, metascore = '') => ({ type: 'app', id, name, metascore, tiny_image: `${S}/${id}/capsule_231x87.jpg` });
// Names, ids and scores as Steam returned them on 28 Dec 2026
const STEAM = [app(3764200, 'Resident Evil Requiem'), app(2592160, 'Dispatch'), app(1145350, 'Hades II', '94'), app(2950840, 'Hades II Original Soundtrack'), app(1693980, 'Dead Space', '87'), app(1238060, 'Dead Space™ 3', '78'), app(47780, 'Dead Space™ 2', '87'), app(17470, 'Dead Space (2008)', '87'), app(1086940, "Baldur's Gate 3", '96'), app(501300, 'What Remains of Edith Finch', '89'), app(4384550, 'Call of Duty®: Black Ops 6')];
const RAWG = [{ id: 56183, slug: 'resident-evil-2002', name: 'Resident Evil (2002)', released: '2002-03-22', background_image: 'https://media.rawg.io/re.jpg', metacritic: 91, genres: [{ name: 'Action' }], platforms: [] }, { id: 77, slug: 'dispatch-2', name: 'Dispatch', released: '2025-10-22', background_image: null, metacritic: null, genres: [], platforms: [] },
  { id: 1, slug: 'metroid-dread', name: 'Metroid Dread', released: '2021-10-08', background_image: 'https://media.rawg.io/dread.jpg', metacritic: 88, genres: [{ name: 'Action' }], platforms: [{ platform: { name: 'Nintendo Switch' } }] },
  { id: 2, slug: 'picross-s', name: 'PICROSS S', released: '2017-09-28', background_image: 'https://media.rawg.io/picross.jpg', metacritic: 67, genres: [{ name: 'Puzzle' }], platforms: [] }];
export const repo = {};
export const net = { down: false, calls: [] };
globalThis.fetch = async (input, init) => {
  const u = new URL(input); net.calls.push(u.href);
  if (net.down) return new Response('busy', { status: 503 });
  const words = q => q.toLowerCase().split(/\W+/).filter(w => w.length > 2);
  if (u.pathname === '/api/storesearch/') return Response.json({ items: STEAM.filter(g => words(u.searchParams.get('term')).some(w => g.name.toLowerCase().includes(w))) });
  if (u.pathname === '/api/appdetails') {
    const id = u.searchParams.get('appids'), g = STEAM.find(x => String(x.id) === id);
    return Response.json({ [id]: g ? { success: true, data: { name: g.name, steam_appid: g.id, header_image: `${S}/${id}/header.jpg`, metacritic: g.metascore ? { score: +g.metascore, url: 'https://www.metacritic.com/game/pc/x' } : undefined, genres: [{ description: 'Action' }, { description: 'RPG' }], release_date: { date: '25 Sep, 2025' } } } : { success: false } });
  }
  if (u.hostname === 'api.github.com') { // the parts of GitHub's contents API that backups use
    if (init.headers.authorization !== 'Bearer good') return new Response('{}', { status: 401 });
    if (u.pathname.includes('/actions/')) { net.dispatched = u.pathname; return new Response(null, { status: u.pathname.includes('/lost/') ? 404 : 204 }); }
    const name = u.pathname.split('/contents/')[1], sha = t => createHash('sha1').update(`blob ${t.length}\0`).update(t).digest('hex');
    if (init.method !== 'PUT') return repo[name] ? Response.json({ sha: sha(repo[name]) }) : new Response('{}', { status: 404 });
    const b = JSON.parse(init.body); if (repo[name] && b.sha !== sha(repo[name])) return new Response('{}', { status: 409 });
    repo[name] = Buffer.from(b.content, 'base64'); net.saves = (net.saves ?? 0) + 1; return Response.json({}, { status: 201 });
  }
  if (u.hostname === 'raw.githubusercontent.com') return net.latest ? Response.json(net.latest) : new Response('', { status: 404 });
  if (/library_600x900_2x\.jpg$/.test(u.pathname) || u.hostname === 'images.igdb.com') return new Response('x', { headers: { 'content-type': 'image/jpeg' } });
  if (u.hostname === 'en.wikipedia.org') { // the parts of Wikipedia's API used for scores
    const q = u.searchParams, page = net.wiki?.[q.get('page')]; if (q.get('list') === 'search') return Response.json({ query: { search: Object.keys(net.wiki ?? {}).filter(t => words(t).some(w => q.get('srsearch').toLowerCase().includes(w))).map(title => ({ title })) } });
    return Response.json(page ? { parse: q.get('prop') === 'text' ? { text: page.html ?? '' } : { wikitext: page.text ?? '' } } : { error: {} });
  }
  if (u.hostname === 'pics.test') return new Response('x', { headers: { 'content-type': u.pathname.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg' } });
  if (u.pathname === '/IStoreBrowseService/GetItems/v1/') {
    const asked = JSON.parse(u.searchParams.get('input_json')), { appid } = asked.ids[0];
    if (!asked.data_request.include_assets) return Response.json({ response: { store_items: asked.ids.map(({ appid }) => ({ appid, success: 1, ...{ 1145350: { best_purchase_option: { final_price_in_cents: '2339', formatted_final_price: 'C$ 23.39', original_price_in_cents: '3899', discount_pct: 40 } }, 1693980: { best_purchase_option: { final_price_in_cents: '7999', formatted_final_price: 'C$ 79.99' } }, 570: { is_free: true }, 47780: { best_purchase_option: { final_price_in_cents: '1999', formatted_final_price: '$19.99' } } }[appid] })) } });
    return Response.json({ response: { store_items: [{ appid, success: 1, assets: { asset_url_format: `steam/apps/${appid}/\${FILENAME}?t=1`, main_capsule: 'abc/capsule_616x353.jpg', library_capsule: 'abc/library_600x900.jpg', library_capsule_2x: 'abc/library_600x900_2x.jpg' } }] } });
  }
  if (u.pathname === '/api/games' && u.searchParams.has('dates')) return Response.json({ results: net.soonRawg ?? [], next: null });
  if (u.pathname === '/api/games') return Response.json({ results: RAWG.filter(g => words(u.searchParams.get('search')).some(w => g.name.toLowerCase().includes(w))) });
  if (/^\/api\/games\/\d+$/.test(u.pathname)) return Response.json(RAWG.find(g => u.pathname.endsWith(`/${g.id}`)));
  // shapes from api-docs.igdb.com
  if (u.hostname === 'id.twitch.tv') return Response.json({ access_token: 'tok', expires_in: 5587808, token_type: 'bearer' });
  if (u.hostname === 'api.igdb.com') {
    if (init.headers.authorization !== 'Bearer tok') return new Response('', { status: 401 });
    if (net.igdbDown) return new Response('', { status: 500 });
    if (net.igdbBad && init.body.includes(net.igdbBad)) return new Response('', { status: 400 });
    if (/first_release_date >/.test(init.body)) return net.soon ? Response.json(net.soon.filter(g => { const [from, to] = [...init.body.matchAll(/first_release_date [<>] (\d+)/g)].map(m => Number(m[1])); return g.first_release_date > from && g.first_release_date < to; })) : new Response('', { status: 400 });
    if (u.pathname.endsWith('/games')) return Response.json([{ id: 7, name: 'Hades', first_release_date: 1600300800 }, { id: 8, name: 'Hades II', first_release_date: 1758758400 }, { id: 9, name: 'Astro Bot', first_release_date: 1725580800, cover: { id: 1, image_id: 'co8abc' } }]);
    return Response.json(/game_id = 8;/.test(init.body) ? [{ id: 1, hastily: 79200, normally: 126000 }] : []);
  }
  return new Response('', { status: 404 });
};
export function makeEnv(extra = {}) {
  const db = new DatabaseSync(':memory:'); forgetSetup(); // empty: the server has to build it
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { last_row_id: Number(db.prepare(sql).run(...args).lastInsertRowid) } }),
  });
  const batch = async list => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  return { DB: { prepare, batch }, APP_PASSWORD: 'test-pass', ...extra };
}
/** A small made-up log. */
const SAMPLE = [['Metroid: Dread', 'finished', '2025-02-01'], ['Hades 2', 'finished', '2025-09-26'], ['Dead Space', 'bounced', '2025-10-01'], ['Edith Finch', 'played', '2024-05-01'], ["Baldur's Gate III", 'ongoing', '2024-01-10'],
  ...'Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel'.split(' ').map((n, i) => [`${n} Quest`, i % 2 ? 'backlog' : 'finished', i % 2 ? null : `2025-0${i + 1}-05`])];
export async function seed(env) {
  await tick(env, '2026-12-29T05:01:00Z');
  for (const [title, status, started] of SAMPLE) await env.DB.prepare('INSERT INTO entries (title, status, started, rating) VALUES (?, ?, ?, ?)').bind(title, status, started, status === 'finished' ? 8 : null).run();
  return SAMPLE.length;
}
export { worker, forgetSetup };
export const tick = (env, at = '2026-12-29T05:01:00Z') => worker.scheduled({ scheduledTime: Date.parse(at) }, env);
