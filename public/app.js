{
/* ---------- Helpers ---------- */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABEL = { playing: 'Playing', ongoing: 'Ongoing', finished: 'Finished', bounced: 'Bounced', played: 'Played', backlog: 'Backlog' };
const label = e => (e.status === 'ongoing' && e.paused ? 'Paused' : LABEL[e.status]);
const PLATFORMS = ['Xbox', 'PlayStation', 'Nintendo Switch', 'PC'];
const nice = (iso, precision) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return precision === 'year' || m === '00' ? y : precision === 'month' ? `${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${+d}, ${y}`; };
const when = e => e.started ?? (e.start_year ? `${e.start_year}-00-00` : e.finished) ?? ''; // a game belongs to the year it was started; 00 means only the year is known
const monthOf = e => (when(e) && e.precision !== 'year' ? +when(e).slice(5, 7) : 0);
const order = e => (when(e) && e.precision === 'year' ? `${when(e).slice(0, 4)}-00-00` : when(e)); // by date started; year-only games come before the dated ones in their year, so new games stay at the front
const yearOf = e => when(e).slice(0, 4) || 'No date';
const money = n => `$${Math.round(n).toLocaleString('en-CA')}`;
const sum = (list, f) => list.reduce((t, x) => t + (f(x) || 0), 0);
const rated = list => list.filter(e => e.rating != null);
const avg = list => (list.length ? (sum(list, e => e.rating) / list.length).toFixed(1) : '–');
const url = u => (/^https:\/\//.test(u ?? '') ? esc(u) : '');

const live = {
  async call(path, method = 'GET', body) {
    let res;
    try { res = await fetch(`/api/${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
    catch { throw new Error('You’re offline. Nothing was saved.'); }
    const data = await res.json().catch(() => ({}));
    if (method !== 'GET') state.edits = (state.edits ?? 0) + 1;
    if (res.status === 401 && path !== 'login') { gameLogCopy.clear(); state.entries = null; $('#sheet').close(); loginScreen(); }
    if (!res.ok) throw new Error(data.error ?? `The server answered ${res.status}.`);
    return data;
  },
  load: () => gameLogCopy.load(), create: e => live.call('entries', 'POST', e),
  save: (id, e) => live.call(`entries/${id}`, 'PATCH', e), remove: id => live.call(`entries/${id}`, 'DELETE'),
  match: (id, pick = {}) => live.call(`entries/${id}/match`, 'POST', pick), search: q => live.call(`search?${new URLSearchParams({ q })}`),
};
const api = window.PREVIEW_API ?? live;
const state = { entries: null, rawg: false, tab: 'home', q: '', status: '', platform: '', genre: '', libYear: '', owned: false, sort: 'mc', year: '', fill: null };
const put = e => { const i = state.entries.findIndex(x => x.id === e.id); if (i < 0) state.entries.push(e); else state.entries[i] = e; return e; };
const find = id => state.entries.find(e => e.id === id);
let toastTimer;
const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); };

/* ---------- Covers ---------- */
const INKS = [['#1746a2', '#f6b8c8', '#fff'], ['#f2c230', '#e2502e', '#15171c'], ['#b6284a', '#f5a15c', '#fff'], ['#0e6e6e', '#f0d9a0', '#fff'], ['#e96a2c', '#23315e', '#15171c'], ['#4b2e83', '#6fc6d9', '#fff'], ['#bcd8ea', '#d9412f', '#15171c'], ['#28303f', '#e9b44c', '#fff']];
// a sticker on the art says how it went; 100% beats every other status
const SEAL = 'M32.0 3.0L38.3 8.3L46.5 6.9L49.3 14.7L57.1 17.5L55.7 25.7L61.0 32.0L55.7 38.3L57.1 46.5L49.3 49.3L46.5 57.1L38.3 55.7L32.0 61.0L25.7 55.7L17.5 57.1L14.7 49.3L6.9 46.5L8.3 38.3L3.0 32.0L8.3 25.7L6.9 17.5L14.7 14.7L17.5 6.9L25.7 8.3Z';
const STICKERS = {
  crown: ['#ffd21f', '<path d="M18 41V25l8 6 6-11 6 11 8-6v16z" fill="#15171c" stroke="#15171c" stroke-width="2.5"/>'],
  check: ['#ffd21f', '<path d="M20 33l8.5 8.5L45 24" stroke="#15171c" stroke-width="7"/>'],
  play: ['#15803d', '<path d="M26.5 21.5v21L44 32z" fill="#fff" stroke="#fff" stroke-width="4"/>'],
  pause: ['#5a6070', '<path d="M25 22v20M39 22v20" stroke="#fff" stroke-width="8"/>'],
  cross: ['#d0281c', '<path d="M23 23l18 18M41 23L23 41" stroke="#fff" stroke-width="7"/>'],
};
function sticker(e) {
  return seal(e.status === 'backlog' ? null : e.completed ? 'crown' : { finished: 'check', playing: 'play', ongoing: e.paused ? 'pause' : 'play', bounced: 'cross' }[e.status]);
}
function seal(kind) {
  return kind ? `<svg class="sticker" data-kind="${kind}" viewBox="-2 -2 68 68" aria-hidden="true"><path d="${SEAL}" stroke="#15171c" stroke-opacity=".45" stroke-width="7"/><path d="${SEAL}" fill="${STICKERS[kind][0]}" stroke="#fff" stroke-width="4"/>${STICKERS[kind][1]}</svg>` : '';
}
/* Art that has loaded once is kept, so coming back to a screen shows it in the first frame. New art fades in. */
const kept = new Map();
const pic = (u, lazy) => (url(u) ? `<img src="${url(u)}" alt="" decoding="sync" ${kept.has(u) ? '' : `class="fresh" ${lazy ? 'loading="lazy"' : ''}`}>` : '');
document.addEventListener('load', ev => { const i = ev.target; if (i.tagName !== 'IMG') return; kept.set(i.getAttribute('src'), i); if (i.classList.contains('fresh')) requestAnimationFrame(() => i.classList.remove('fresh')); }, true);
/** Fetch the art at the top of each screen before it's asked for. */
function warmUp() {
  const by = list => [...list].sort((a, b) => order(b).localeCompare(order(a)) || b.id - a.id), back = state.entries.filter(e => e.status === 'backlog').sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0));
  for (const u of new Set([...by(logged()).slice(0, 14), ...back.slice(0, 10)].map(e => e.art_url))) if (url(u) && !kept.has(u)) { const i = new Image(); i.onload = () => kept.set(u, i); i.src = u; }
}
const inks = e => { let h = 0; for (const c of e.title) h = (h * 31 + c.charCodeAt(0)) >>> 0; return INKS[h % INKS.length]; };
// RAWG's pictures often have no title in them, so the case prints it on top
const untitled = e => /^https:\/\/(media\.rawg\.io|images\.igdb\.com)\//.test(e.art_url ?? '');
function cover(e, busy) {
  const [bg, shape, on] = inks(e);
  return `<span class="case ${busy ? 'busy' : ''}" data-p="${esc(e.platform)}"><span class="band"><span>${esc(e.platform ?? '')}</span><span>${e.completed ? '100%' : e.status === 'backlog' && e.owned ? 'Owned' : ''}</span></span>
    <span class="art ${untitled(e) ? 'named' : ''}" style="--cover:${bg};--shape:${shape};--on:${on}"><span class="word ${e.title.length > 30 ? 'long' : ''}"><b>${esc(e.title)}</b></span>${pic(e.art_url, true)}${sticker(e)}</span></span>`;
}
document.addEventListener('error', ev => { if (ev.target.tagName === 'IMG') ev.target.remove(); }, true); // broken art falls back to the drawn cover
const scoreBox = r => `<span class="score ${r == null ? 'none' : ''}" ${r == null ? 'title="Not rated"' : ''}>${r ?? '–'}</span>`;
const tile = e => `<button class="tile" data-open="${e.id}">${cover(e)}<span class="under">${scoreBox(e.rating)}<span><span class="name">${esc(e.title)}</span><span class="soft">${(state.tab === 'library' && SORTS[sorting().by].says?.(e)) || `${label(e)}${monthOf(e) ? `, ${MONTHS[monthOf(e) - 1]}` : ''}`}</span></span></span></button>`;
/** Dollars per hour to beat: what you paid, or Steam's regular price when that isn't filled in. Null when either half is missing. */
const costOf = e => e.price ?? state.prices?.[e.id] ?? null;
const perHour = e => (e.hltb && costOf(e) != null ? costOf(e) / e.hltb : null);
const rate = e => (perHour(e) == null ? '' : perHour(e) === 0 ? 'Free' : `$${perHour(e).toFixed(2)} an hour`);
const unreleased = e => !!e.released && e.released > today();
const backTile = e => `<button class="tile" data-open="${e.id}">${cover(e)}<span class="under">${e.metacritic ? `<span class="mc" title="Metacritic">${e.metacritic}</span>` : scoreBox(null)}<span><span class="name">${esc(e.title)}</span><span class="soft">${unreleased(e) ? `Out ${shortDate(e.released)}` : e.hltb ? `${e.hltb} h to beat` : 'No time yet'}${rate(e) ? `<br>${rate(e)}` : ''}</span></span></span></button>`;

/* ---------- Backlog or library, never both ----------
   Logging a backlog game moves it. Playing it again later is another run in the library. */
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, xiii: 13, xv: 15, xvi: 16 };
const nameKey = t => (t ?? '').replace(/[™®©]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean).map(w => ROMAN[w] ?? w).join('');
/** Entries for the same game: same name however it's punctuated, or the same confirmed match. Years apart, a shared name is a remake. */
const sameEra = (a, b) => !a || !b || Math.abs(Date.parse(a) - Date.parse(b)) < 730 * 864e5;
function sameGame(g) {
  const key = nameKey(g.title), sure = g.match_state === 'matched';
  return state.entries.filter(e => e.id !== g.id && ((key && nameKey(e.title) === key && sameEra(g.released, e.released)) || (sure && e.match_state === 'matched' && ((g.rawg_id && g.rawg_id === e.rawg_id) || (g.steam_id && g.steam_id === e.steam_id)))));
}
const inBacklog = g => sameGame(g).find(e => e.status === 'backlog');
const playedBefore = g => sameGame(g).filter(e => e.status !== 'backlog').sort((a, b) => order(b).localeCompare(order(a)));
const inBoth = () => state.entries.filter(e => e.status === 'backlog' && playedBefore(e).length).sort((a, b) => a.title.localeCompare(b.title));
const history = e => `${label(e)}${when(e) ? `, ${e.precision === 'day' && monthOf(e) ? `${MONTHS[monthOf(e) - 1]} ${when(e).slice(0, 4)}` : nice(when(e), e.precision)}` : ''}`;

/* ---------- Screens ---------- */
const credit = () => `<footer>Game details from <a href="https://rawg.io" target="_blank" rel="noopener">RAWG</a>, <a href="https://store.steampowered.com" target="_blank" rel="noopener">Steam</a>${state.beat?.on ? ', <a href="https://www.igdb.com" target="_blank" rel="noopener">IGDB</a>' : ''} and <a href="https://en.wikipedia.org" target="_blank" rel="noopener">Wikipedia</a>. Scores by <a href="https://www.metacritic.com" target="_blank" rel="noopener">Metacritic</a>.${state.version ? `<p class="version">Version ${state.version}</p>` : ''}</footer>`;
const hits = e => !state.q || `${e.title} ${e.notes ?? ''}`.toLowerCase().includes(state.q.toLowerCase());
const logged = () => state.entries.filter(e => e.status !== 'backlog');
const allGenres = list => [...new Set(list.flatMap(e => e.genres))].sort();

const libraryList = () => logged().filter(e => hits(e) && (!state.status || e.status === state.status) && (!state.platform || e.platform === state.platform) && (!state.genre || e.genres.includes(state.genre)) && (!state.libYear || yearOf(e) === state.libYear));
/* Sorting the library: what each choice compares, how its two directions read, and the headings it makes. Games with nothing to compare always come last. */
const addedAt = e => new Date(`${(e.created_at ?? '').replace(' ', 'T').replace(/Z?$/, 'Z')}`), addedOn = e => (d => (isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`))(addedAt(e));
const STAGE = ['Playing', 'Ongoing', 'Paused', 'Finished', 'Bounced', 'Played'], newer = (a, b) => order(b).localeCompare(order(a)) || b.id - a.id;
const DATE = ['Newest first', 'Oldest first'], flat = (name, of) => e => (of(e) == null ? { Metacritic: 'No Metacritic score', 'Time played': 'No time logged' }[name] ?? `No ${name.toLowerCase()}` : name), dollars = n => (n === 0 ? 'Free' : `$${n.toFixed(2)}`), sortTitle = e => e.title.replace(/^(the|a|an) /i, ''), paidPerHour = e => (e.price != null && e.hours > 0 ? e.price / e.hours : null);
const flatBy = (name, ways, of, says, more) => ({ name, ways, of, head: flat(name, of), says: e => (of(e) == null ? '' : says(of(e), e)), ...more });
const SORTS = {
  started: { name: 'Date started', ways: DATE, of: e => order(e) || null, head: yearOf },
  finished: { name: 'Date finished', ways: DATE, of: e => e.finished, head: e => e.finished?.slice(0, 4) ?? 'No finish date', says: e => (e.finished ? nice(e.finished, e.precision) : '') },
  added: { name: 'Date added', ways: DATE, of: e => (addedOn(e) ? +addedAt(e) : null), head: e => (addedOn(e) ? nice(addedOn(e)) : 'No date') },
  released: { name: 'Release date', ways: DATE, of: e => e.released, head: e => e.released?.slice(0, 4) ?? 'No release date', says: e => (e.released ? nice(e.released) : '') },
  rating: { name: 'My rating', ways: ['Highest first', 'Lowest first'], of: e => e.rating, head: e => (e.rating == null ? 'Not rated' : `Rated ${e.rating}`) },
  critics: flatBy('Metacritic', ['Highest first', 'Lowest first'], e => e.metacritic || null, n => `Metacritic ${n}`),
  hours: flatBy('Time played', ['Most first', 'Least first'], e => e.hours, n => `${Math.round(n * 10) / 10} h`),
  beat: flatBy('Time to beat', ['Longest first', 'Shortest first'], e => e.hltb, n => `${n} h to beat`),
  price: flatBy('Price', ['Highest first', 'Lowest first'], e => e.price, dollars),
  value: flatBy('Cost per hour', ['Lowest first', 'Highest first'], paidPerHour, n => (n === 0 ? 'Free' : `${dollars(n)} an hour`), { asc: true }),
  status: { name: 'Status', ways: ['Playing first', 'Played first'], of: e => STAGE.indexOf(label(e)), head: label, asc: true },
  console: { name: 'Console', ways: ['A to Z', 'Z to A'], of: e => e.platform || null, head: e => e.platform || 'No console', asc: true, text: true },
  title: { name: 'Title', ways: ['A to Z', 'Z to A'], of: sortTitle, head: () => 'Title', asc: true, text: true },
};
const SETS = [['Dates', ['started', 'finished', 'added', 'released']], ['Scores', ['rating', 'critics']], ['Time and money', ['hours', 'beat', 'price', 'value']], ['Other', ['status', 'console', 'title']]];
const sorting = () => { const [by, up] = (localGet('lib-sort') ?? '').split(' '); return { by: SORTS[by] ? by : 'started', up: up === 'up' }; };
function librarySorted() {
  const { by, up } = sorting(), { of, asc, text } = SORTS[by], turn = up === !!asc ? -1 : 1;
  return libraryList().map(e => ({ e, v: of(e) })).sort((a, b) => (a.v == null) - (b.v == null) || (a.v === b.v ? 0 : (text ? a.v.localeCompare(b.v, 'en', { sensitivity: 'base', numeric: true }) : a.v < b.v ? -1 : 1) * turn) || newer(a.e, b.e) * (by === 'started' && up ? -1 : 1)).map(x => x.e);
}
const sortBar = () => { const { by, up } = sorting(); return `<label for="lib-sort">Sort by</label><select id="lib-sort">${SETS.map(([n, l]) => `<optgroup label="${n}">${l.map(k => `<option value="${k}" ${k === by ? 'selected' : ''}>${SORTS[k].name}</option>`).join('')}</optgroup>`).join('')}</select><button data-act="turn">${SORTS[by].ways[+up]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${up ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'}"/></svg></button>`; };
const sortNow = (by, up) => { localSet('lib-sort', `${by}${up ? ' up' : ''}`); const t = document.createElement('template'); t.innerHTML = sortBar(); $('[data-act=turn]').innerHTML = t.content.querySelector('button').innerHTML; $('#results').innerHTML = results(); };
const filterLabel = () => { const n = [state.status, state.libYear, state.platform, state.genre].filter(Boolean).length; return n ? `Filter (${n})` : 'Filter'; };
function results() {
  if (state.tab === 'backlog') {
    const by = { mc: (a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0), title: () => 0, beat: (a, b) => (a.hltb ?? 1e9) - (b.hltb ?? 1e9), value: (a, b) => (perHour(a) ?? 1e9) - (perHour(b) ?? 1e9), new: (a, b) => b.id - a.id }[state.sort];
    const list = state.entries.filter(e => e.status === 'backlog' && hits(e) && (!state.owned || e.owned)).sort((a, b) => by(a, b) || a.title.localeCompare(b.title));
    return list.length ? `<div class="grid" style="margin-top:14px">${list.map(backTile).join('')}</div>` : `<p class="wait">Nothing here. Add a game and set it to Backlog.</p>`;
  }
  const list = librarySorted(), { head } = SORTS[sorting().by];
  if (!list.length) return `<p class="wait">No games match. Clear a filter or add one.</p>`;
  const groups = new Map(); for (const e of list) { const k = head(e); if (groups.has(k)) groups.get(k).push(e); else groups.set(k, [e]); }
  return [...groups].map(([y, g]) => `<section><div class="year"><h2>${esc(y)}</h2><span class="soft">${g.length} ${g.length === 1 ? 'game' : 'games'}${rated(g).length && !/^Rated/.test(y) ? `, average ${avg(rated(g))}` : ''}</span></div><div class="grid">${g.map(tile).join('')}</div></section>`).join('');
}
const yearsLogged = () => [...new Set(logged().map(yearOf))].filter(y => y !== 'No date').sort().reverse();
const inYear = y => logged().filter(e => yearOf(e) === y);
const finishedIn = y => inYear(y).filter(e => e.status === 'finished').length;
const tally = (list, f) => { const m = {}; for (const e of list) for (const k of [f(e)].flat()) if (k != null) m[k] = (m[k] ?? 0) + 1; return m; };
const columns = pairs => { const top = Math.max(1, ...pairs.map(p => p[1])); return `<div class="cols">${pairs.map(([l, n]) => `<div title="${esc(l)}: ${n}">${n || ''}<i style="height:${n ? Math.max(3, (n / top) * 110) : 0}px"></i><span>${esc(l)}</span></div>`).join('')}</div>`; };
const bars = (pairs, of) => { const top = Math.max(1, ...pairs.map(p => p[1])); return `<div class="bars">${pairs.map(([l, n]) => `<span>${esc(l)}</span><i style="width:${(n / top) * 100}%"></i><b>${of ? `${Math.round((n / of) * 100)}%` : n}</b>`).join('')}</div>`; };
const num = (dt, dd, note) => `<div><dt>${dt}</dt><dd>${dd}</dd>${note ? `<dd class="note">${note}</dd>` : ''}</div>`;
const finishedLength = list => list.filter(e => e.status === 'finished' && e.hours);

/* Home: one year. Opens on this year from its first game, until then on the last year that has any. */
function homeYear() {
  const now = today().slice(0, 4), years = [...new Set([now, ...yearsLogged()])].sort();
  const pick = years.includes(state.year) ? state.year : [...years].reverse().find(y => y <= now && inYear(y).length) ?? now;
  return { y: pick, i: years.indexOf(pick), years };
}
/** Shown on Home and Stats when the shared template has moved on. */
function updateNotice() {
  const u = state.update; if (!u) return '';
  return `<section class="panel update" id="update"><h3>An update is ready</h3>${u.news.length ? `<ul>${u.news.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}${u.button ? '<button class="primary" data-act="update">Update now</button>' : `<a class="button" href="${esc(u.link)}" target="_blank" rel="noopener">Update on GitHub</a>`}<p class="soft small" role="status">${u.button ? 'Takes about two minutes. Your games stay as they are.' : 'Your games stay as they are.'}</p></section>`;
}
/** Start it, then wait for the new version to be the one answering. */
async function updateNow(button) {
  const say = text => { for (const p of $$('#update [role=status]')) p.textContent = text; }; button.disabled = true; button.textContent = 'Updating…';
  try {
    await live.call('update', 'POST', {}); say('Updating. The app will reload by itself in about two minutes.');
    for (let i = 0; i < 48; i++) { await new Promise(r => setTimeout(r, 10000)); const v = await live.call('version').catch(() => null); if (v?.version >= state.update.version) { location.reload(); return; } }
    throw new Error('This is taking longer than usual. Open the app again in a few minutes.');
  } catch (e) { say(e.message); button.disabled = false; button.textContent = 'Update now'; }
}
function homeScreen() {
  const waiting = state.entries.filter(e => e.match_state === 'pending').length;
  const { y, i, years } = homeYear(), list = inYear(y).sort((a, b) => order(a).localeCompare(order(b)) || a.id - b.id);
  const timed = finishedLength(list), tagged = list.filter(e => e.genres.length), genres = Object.entries(tally(list, e => e.genres)).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const step = (to, label, d) => `<button data-year="${to ?? ''}" aria-label="${label}" ${to ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
  return `<header class="hero"><div class="brand"><img src="brand/mark.svg" alt="" width="44" height="44"><h1><img src="brand/word.svg" alt="Game Log" width="136" height="30"></h1><div class="yearpick">${step(years[i - 1], 'Previous year', 'M15 5l-7 7 7 7')}<h2>${y}</h2>${step(years[i + 1], 'Next year', 'M9 5l7 7-7 7')}</div></div>
    ${list.length ? `<div id="shelf" class="shelf">${list.map(spine).join('')}</div>
    <div class="scrub" ${list.length < 2 ? 'hidden' : ''}><input id="scrub" type="range" min="0" max="${list.length - 1}" step="0.01" value="${list.length - 1}" aria-label="Browse the shelf. Press Enter to open a game."></div>` : `<div class="plank"></div><p class="bare-note">Nothing on the ${y} shelf yet. Tap + to add your first game.</p>`}${state.entries.length || api.preview ? '' : '<button class="primary imp-first" data-act="import">Import a list of games</button>'}</header>${api.preview ?? `<p id="filling" class="filling" role="status" ${waiting ? '' : 'hidden'}>${fillText(waiting)}</p>`}${updateNotice()}${nowPlaying()}
  <dl class="nums">${num('Games', list.length, `${finishedIn(y)} finished`)}${num('Average rating', avg(rated(list)), `${rated(list).length} rated`)}${num('Average length', timed.length ? `${Math.round(sum(timed, e => e.hours) / timed.length)} h` : '–', timed.length ? `From ${timed.length} finished ${timed.length === 1 ? 'game' : 'games'}` : 'Needs hours on finished games')}${num('Hours played', sum(list, e => e.hours) ? Math.round(sum(list, e => e.hours)).toLocaleString('en-CA') : '–', sum(list, e => e.price) ? `${money(sum(list, e => e.price))} spent` : '')}</dl>
  <div class="stats"><section><h2>Genre mix</h2>${genres.length ? `${bars(genres, tagged.length)}<p class="soft small">${tagged.length < list.length ? `From the ${tagged.length} of ${list.length} games with genres so far. ` : ''}A game can count in more than one.</p>` : '<p class="soft">No genres for this year yet.</p>'}</section>
  <section id="monthly">${monthly(list)}</section></div>${credit()}`;
}
/* Games each month, or the hours they took. Hours sit in the month a game was started. */
function monthly(list) {
  const hours = state.byHours && list.some(e => e.hours), inMonth = n => list.filter(e => monthOf(e) === n + 1), dated = list.filter(monthOf), missing = list.length - dated.length;
  const note = missing ? ` ${missing} ${missing === 1 ? 'game has' : 'games have'} only a year, so ${missing === 1 ? 'it isn’t' : 'they aren’t'} shown here.` : '';
  return `<div class="split"><h2>Month by month</h2><div class="seg" role="group" aria-label="Show">${[['', 'Games'], ['1', 'Hours']].map(([v, l]) => `<button data-by="${v}" aria-pressed="${!!v === !!hours}" ${v && !list.some(e => e.hours) ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>
    ${columns(MONTHS.map((m, n) => [m, hours ? Math.round(sum(inMonth(n), e => e.hours)) : inMonth(n).length]))}<p class="soft small">${hours ? `From the ${dated.filter(e => e.hours).length} games with hours, by the month you started them.` : 'By the month you started them.'}${note}</p>`;
}
/* What's on the go: anything Playing, plus live games that aren't paused. */
function nowPlaying() {
  const on = state.entries.filter(e => e.status === 'playing' || (e.status === 'ongoing' && !e.paused)).sort((a, b) => (a.status === 'ongoing') - (b.status === 'ongoing') || when(b).localeCompare(when(a)));
  return `<section class="now"><h2>Now playing${on.length > 1 ? ` <span class="soft">${on.length}</span>` : ''}</h2>${on.length ? `<div class="row">${on.map(e => `<button class="going" data-open="${e.id}" aria-label="${esc(e.title)}, ${label(e)}">${cover(e)}</button>`).join('')}</div>` : '<p class="soft">Nothing on the go. Add a game with +, or start one from your <button class="plain" data-tab="backlog">backlog</button>.</p>'}</section>`;
}
function libraryScreen() {
  const all = logged();
  return `<div class="top"><h1>Library</h1><a class="cave" href="/cave">3D cave</a><button id="filters" aria-haspopup="dialog">${filterLabel()}</button></div>
  <input id="q" type="search" placeholder="Search ${all.length} games" aria-label="Search titles and notes" value="${esc(state.q)}">
  <div id="sorts">${sortBar()}</div>
  <div id="results">${results()}</div>${credit()}`;
}
/* ---------- Pick my next game ----------
   Four quick questions, then the best match in the backlog and why. Runs entirely on this page. */
let quiz = null;
const usual = () => sum(rated(logged()), e => e.rating) / (rated(logged()).length || 1);
/** How much better or worse than usual you rate each genre, pulled toward zero when there are few to go on. */
function tastes() {
  const mid = usual(), t = {}; for (const e of rated(logged())) for (const g of e.genres) (t[g] ??= []).push(e.rating);
  return Object.fromEntries(Object.entries(t).map(([g, l]) => { const mean = sum(l, x => x) / l.length; return [g, { mean, n: l.length, lift: (mean - mid) * (l.length / (l.length + 4)) }]; }));
}
const waiting = () => state.entries.filter(e => e.status === 'backlog' && !unreleased(e) && !playedBefore(e).length);
function questions() {
  const count = Object.entries(tally(waiting(), e => e.genres)).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([g]) => [g, g]), owned = waiting().filter(e => e.owned).length;
  return [
    ['time', 'How much time do you have?', [['short', 'Under 10 hours'], ['medium', '10 to 25 hours'], ['long', 'Over 25 hours'], ['any', 'Doesn’t matter']]],
    ['genre', 'What are you in the mood for?', [...count, ['any', 'Surprise me']]],
    ...(owned && owned < waiting().length ? [['own', 'Does it have to be one you own?', [['yes', 'Only what I own'], ['no', 'I’d buy something']]]] : []),
    ['want', 'What matters most?', [['score', 'Great reviews'], ['taste', 'Like my favourites'], ['value', 'Good value'], ['old', 'It’s waited long enough']]],
  ];
}
const inTime = { short: h => h < 10, medium: h => h >= 10 && h <= 25, long: h => h > 25 };
/** Best first, each with its reasons. When nothing fits every answer, the least important ones are let go, and `loose` says which. */
function recommend(a) {
  const all = waiting(), t = tastes(), mid = usual(), loose = [], tests = { own: e => a.own !== 'yes' || e.owned, time: e => !inTime[a.time] || (e.hltb && inTime[a.time](e.hltb)), genre: e => !a.genre || a.genre === 'any' || e.genres.includes(a.genre) };
  let on = ['own', 'genre', 'time'], list = all.filter(e => on.every(k => tests[k](e)));
  for (const drop of ['time', 'genre', 'own']) { if (list.length) break; on = on.filter(k => k !== drop); loose.push(drop); list = all.filter(e => on.every(k => tests[k](e))); }
  const lift = e => (e.genres.length ? sum(e.genres, g => t[g]?.lift ?? 0) / e.genres.length : 0), oldest = [...all].sort((x, y) => x.id - y.id), wait = e => 1 - oldest.indexOf(e) / Math.max(1, oldest.length - 1), part = { score: e => ((e.metacritic ?? 68) - 70) / 5, taste: e => lift(e) * 4, value: e => (perHour(e) == null ? -1 : 4 - Math.min(perHour(e), 6)), old: e => wait(e) * 4 };
  const weigh = e => part.score(e) * 0.5 + part.taste(e) * 0.5 + (e.owned ? 0.6 : 0) + (part[a.want]?.(e) ?? 0) * 1.6;
  const loved = rated(logged()).filter(e => e.rating >= Math.max(8, mid + 0.5));
  const kin = e => loved.map(l => ({ l, same: e.genres.filter(g => l.genres.includes(g)) })).filter(k => k.same.length >= Math.min(2, e.genres.length) && k.same.length).sort((x, y) => y.same.length / y.l.genres.length - x.same.length / x.l.genres.length || y.same.length - x.same.length || y.l.rating - x.l.rating)[0];
  const why = e => {
    const best = e.genres.filter(g => t[g]?.n >= 3 && t[g].mean > mid + 0.15).sort((x, y) => t[y].mean - t[x].mean)[0], r = { time: e.hltb && `About ${e.hltb} h to beat${inTime[a.time]?.(e.hltb) ? ', right in your range' : ''}`, taste: (k => (k ? `The same mix of ${k.same.slice(0, 2).join(' and ')} as ${k.l.title}, which you gave ${/^8/.test(k.l.rating) ? 'an' : 'a'} ${k.l.rating}` : best && `You rate ${best} games ${t[best].mean.toFixed(1)} on average. Your usual is ${mid.toFixed(1)}`))(kin(e)), score: e.metacritic && `${e.metacritic} on Metacritic`, value: perHour(e) != null && (perHour(e) === 0 ? 'It’s free' : `${rate(e)}${e.price == null ? ' at Steam’s full price' : ''}`), own: e.owned && 'You already own it', old: wait(e) > 0.7 && 'It’s been in your backlog longer than most' };
    return [...new Set([a.want, 'time', 'taste', 'score', 'own', 'value', 'old'])].map(k => r[k]).filter(Boolean).slice(0, 4);
  };
  return { loose, list: list.map(e => ({ e, n: weigh(e) })).sort((x, y) => y.n - x.n || x.e.title.localeCompare(y.e.title)).map(({ e }) => ({ e, why: why(e) })) };
}
function askNext() {
  const all = questions(), i = quiz.step, q = all[i]; if (!q) return showPick();
  show(`${bar('Pick my next game')}<div class="body quiz"><div class="dots" role="img" aria-label="Question ${i + 1} of ${all.length}">${all.map((_, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div><h2>${q[1]}</h2><div class="answers">${q[2].map(([v, l]) => `<button data-answer="${esc(v)}" aria-pressed="${quiz.a[q[0]] === v}">${esc(l)}</button>`).join('')}</div>${i ? '<button class="plain" data-act="quiz-back">Back</button>' : ''}</div>`);
}
function showPick() {
  quiz.found ??= recommend(quiz.a); const { list, loose } = quiz.found, top = list[quiz.at % list.length], next = [1, 2].map(n => list[(quiz.at + n) % list.length]).filter((x, n, l) => x && x !== top && l.indexOf(x) === n), said = { time: 'length', genre: 'genre', own: 'owning it already' };
  show(`${bar('Play this next')}<div class="body quiz" data-id="${top.e.id}">${cover(top.e)}<h2>${esc(top.e.title)}</h2>${loose.length ? `<p class="soft">Nothing in your backlog fit every answer, so I let go of ${loose.map(k => said[k]).join(' and ')}.</p>` : ''}<ul class="why">${top.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
    <div class="row wrap"><button class="primary" data-act="start">Start playing</button><button data-open="${top.e.id}">See details</button>${list.length > 1 ? '<button data-act="quiz-next">Show me another</button>' : ''}</div>
    ${next.length ? `<div><h3>Also a good fit</h3><div class="grid two-up">${next.map(x => backTile(x.e)).join('')}</div></div>` : ''}<button class="plain" data-act="quiz">Start over</button></div>`);
}
/* ---------- Release radar ----------
   Games on their way in the next year, or out in the last three months. Adding one puts it in the backlog, not owned, with its date. */
const shortDate = iso => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}${iso.slice(0, 4) === today().slice(0, 4) ? '' : `, ${iso.slice(0, 4)}`}`;
const daysTo = iso => Math.round((Date.parse(iso) - Date.parse(today())) / 864e5);
const countdown = n => (n <= 0 ? 'Out today' : n === 1 ? 'Tomorrow' : n < 14 ? `In ${n} days` : n < 60 ? `In ${Math.round(n / 7)} weeks` : `In ${Math.round(n / 30.4)} months`);
const ago = n => (n <= 0 ? 'Out today' : n === 1 ? 'Yesterday' : n < 14 ? `${n} days ago` : `${Math.round(n / 7)} weeks ago`);
const recent = () => state.soon === 'recent', radarNow = () => state.radar?.[state.soon];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const asGame = g => ({ title: g.name, released: g.date });
function soonRow(g) {
  const back = inBacklog(asGame(g)), past = back ? null : playedBefore(asGame(g))[0], [bg, , on] = inks(asGame(g));
  return `<article class="soon"><span class="poster" style="--cover:${bg};--on:${on}"><b>${esc(g.name)}</b>${pic(g.cover ?? g.wide, true)}</span><span class="about"><b>${esc(g.name)}</b><span>${g.exact ? `${shortDate(g.date)}<span class="soft"> ${recent() ? ago(-daysTo(g.date)) : countdown(daysTo(g.date))}</span>` : esc(g.when)}</span><span class="soft small">${esc([g.platforms.join(', '), g.genres.slice(0, 2).join(', ')].filter(Boolean).join('. '))}</span>${recent() && g.critics ? `<span class="small">Critics ${g.critics}</span>` : ''}</span>${back ? `<button data-open="${back.id}" class="have">In backlog</button>` : past ? `<button data-open="${past.id}" class="have">Played</button>` : `<button class="primary" data-radar="${esc(g.key)}" aria-label="Add ${esc(g.name)} to backlog">Add</button>`}</article>`;
}
function radarList() {
  const r = radarNow(), past = recent(); if (!r) return `<p class="wait">${past ? 'Looking at what came out…' : 'Looking at what’s coming…'}</p>`;
  if (r.error) return `<p class="wait">${esc(r.error)}</p>`; if (r.off) return '<p class="wait">Add a RAWG key in Cloudflare to see releases here.</p>';
  const on = localGet('radar-on') ?? '', list = r.games.filter(g => (past ? g.date <= today() : g.date >= today()) && (!on || g.platforms.includes(on)) && hits({ title: g.name })); if (!list.length) return '<p class="wait">Nothing here right now. Try another console.</p>';
  const by = past ? state.recentBy : state.awaited ? 'awaited' : ''; if (by) return `<div class="soons">${[...list].sort((a, b) => (b[by] ?? 0) - (a[by] ?? 0) || b.awaited - a.awaited).slice(0, 50).map(soonRow).join('')}</div>`;
  const groups = new Map(); for (const g of [...list].sort((a, b) => (past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || b.awaited - a.awaited)) { const k = g.exact || past ? `${LONG[+g.date.slice(5, 7) - 1]} ${g.date.slice(0, 4)}` : 'No exact date yet'; groups.set(k, [...(groups.get(k) ?? []), g]); }
  const late = groups.get('No exact date yet'); if (late) { groups.delete('No exact date yet'); groups.set('No exact date yet', late); }
  return [...groups].map(([k, l]) => `<section><div class="year"><h2>${k}</h2><span class="soft">${plural(l.length, 'game')}</span></div><div class="soons">${l.map(soonRow).join('')}</div></section>`).join('');
}
const redrawRadar = () => { const el = $('#radar'); if (el) el.innerHTML = radarList(); };
async function loadRadar() { const tab = state.soon, all = state.radar ??= {}; if (all[tab] && !all[tab].error) return; try { all[tab] = await live.call(tab === 'recent' ? 'radar?recent=1' : 'radar'); } catch (e) { all[tab] = { error: e.message }; } redrawRadar(); }
async function addFromRadar(button) {
  const g = radarNow().games.find(x => x.key === button.dataset.radar), mine = localGet('radar-on') || localGet('platform'); button.disabled = true; button.textContent = 'Adding…';
  try {
    const e = put(await live.call('radar', 'POST', { key: g.key, platform: mine })); redrawRadar(); toast(`${g.name} is in your backlog`);
    api.match(e.id).then(r => { put(r.entry); priceNow(r.entry); }).catch(() => {}); // better art and Steam's price, when there are any
  } catch (e) { button.disabled = false; button.textContent = 'Add'; toast(e.message); }
}
const backlogTabs = () => `<div class="tabs" role="group" aria-label="Show">${[['', 'My backlog'], ['soon', 'Release radar'], ['recent', 'Recent']].map(([v, l]) => `<button data-soon="${v}" aria-pressed="${v === (state.soon ?? '')}">${l}</button>`).join('')}</div>`;
function radarScreen() {
  loadRadar(); const on = localGet('radar-on') ?? '';
  return `<div class="top"><h1>Backlog</h1></div>${backlogTabs()}
  <div class="row">${[['', 'All'], ...PLATFORMS.map(p => [p, p])].map(([v, l]) => `<button data-console="${v}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>
  <div class="row tight">${(recent() ? [['', 'Newest'], ['awaited', 'Most popular'], ['critics', 'Top rated']] : [['', 'By date'], ['1', 'Most awaited']]).map(([v, l]) => `<button data-awaited="${v}" aria-pressed="${v === ((recent() ? state.recentBy : state.awaited) ?? '')}">${l}</button>`).join('')}</div>
  <div id="radar">${radarList()}</div>${credit()}`;
}
function backlogScreen() {
  if (state.soon) return radarScreen();
  return `<div class="top"><h1>Backlog</h1><button id="owned" aria-pressed="${state.owned}">Owned only</button></div>${backlogTabs()}${waiting().length > 1 ? '<button class="pick-next" data-act="quiz"><b>Pick my next game</b><span>A few quick questions, one recommendation</span></button>' : ''}
  <input id="q" type="search" placeholder="Search ${state.entries.filter(e => e.status === 'backlog').length} games" aria-label="Search the backlog" value="${esc(state.q)}">
  <div class="row">${[['mc', 'Top rated'], ['new', 'Newest'], ['beat', 'Shortest'], ['value', 'Cost per hour'], ['title', 'A to Z']].map(([v, l]) => `<button data-sort="${v}" aria-pressed="${v === state.sort}">${l}</button>`).join('')}</div>
  ${(both => (both.length ? `<section class="panel tidy"><h3>${both.length} ${both.length === 1 ? 'game is' : 'games are'} already in your library</h3><ul>${both.map(e => `<li>${esc(e.title)} <span class="soft">${history(playedBefore(e)[0])}</span></li>`).join('')}</ul><button class="primary" data-act="tidy">Remove ${both.length === 1 ? 'it' : `all ${both.length}`} from backlog</button><p class="soft small">Your library entries stay. This can’t be undone.</p></section>` : ''))(inBoth())}<div id="results">${results()}</div>${credit()}`;
}
function backupPanel() {
  const { at, error } = state.backup ?? {}, day = at && new Date(at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  return `<h3>Weekly backup to GitHub</h3><p>${day ? `Last backup: ${day}.` : 'No backup yet.'}</p>${error ? `<p class="err">The latest try didn’t work. ${esc(error)}</p>` : ''}<button data-act="backup">Back up now</button>`;
}
/* ---------- Importing a list (import.js, fetched when it's wanted) ---------- */
const gaps = () => import('./gaps.js'), forGaps = () => ({ state, sheet, show, bar, esc, plural, nice, label, order, yearOf, today, find, cover, PLATFORMS, put, call: live.call, done: () => { if (state.entries) draw(); } });
const importer = () => import('./import.js'), forImport = () => ({ state, sheet, show, bar, esc, plural, nice, nameKey, toast, put, call: live.call, open: tab => (state.tab === tab ? draw() : openTab(tab)), done: () => { draw(); fillAll(); } });
/** The latest import, for two weeks, so it can be taken back. */
function lastImport() {
  const all = new Map(); for (const e of state.entries) { const m = /^import:([a-z0-9]+):/.exec(e.source ?? ''); if (m) all.set(m[1], (all.get(m[1]) ?? 0) + 1); } const [stamp, n] = [...all].sort((a, b) => parseInt(b[0], 36) - parseInt(a[0], 36))[0] ?? [], at = parseInt(stamp, 36); if (!stamp || Date.now() - at > 14 * 864e5) return '';
  return `<section class="panel" id="imported"><h3>Your last import</h3><p>${plural(n, 'game')} on ${new Date(at).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' })}. Undoing it removes them, along with any changes you’ve made to them since.</p><button data-act="un-import" data-stamp="${stamp}">Undo this import</button></section>`;
}
/* ---------- Stats (stats.js) and its Extras page ---------- */
let numbers; const stats = () => numbers ??= window.gameStats({ state, esc, plural, sum, rated, when, monthOf, yearOf, order, money, nice, label, MONTHS, LONG, nameKey, logged, today, costOf, scoreBox, show, bar, detail });
const attention = () => state.entries.some(e => e.match_state === 'review') || state.backup?.error || state.beat?.error || state.update;
function statsScreen() {
  if (state.extras) return extrasScreen();
  return stats().html(`${reviewBanner()}<div class="top"><h1>Stats</h1><button data-act="extras" ${attention() ? 'class="news" aria-label="Extras, something needs a look"' : ''}>Extras</button></div>`, `<div class="stats">${pastReviews()}</div>${credit()}`);
}
async function countGaps() { try { const n = (await gaps()).count(forGaps()), p = $('#gap-count'); if (!p) return; p.textContent = n ? `${plural(n, 'game')} in your library ${n === 1 ? 'is' : 'are'} missing a detail like a rating, price or time played.` : 'Nothing in your library is missing the main details.'; } catch {} }
/** The upkeep: lookups, lists in and out, backup, the reel, signing out. */
function extrasScreen() {
  const pending = state.entries.filter(e => e.match_state === 'pending').length, review = state.entries.filter(e => e.match_state === 'review');
  return `<div class="top"><h1>Extras</h1><button data-act="extras">Back to stats</button></div><div class="extras">${updateNotice()}${api.preview ? '' : `<section class="panel"><h3>Your list</h3><p>Bring games in from a CSV, or save a copy of everything here.</p><div class="row wrap"><button data-act="import">Import a list</button><a class="button" href="/api/export" download>Download as CSV</a></div></section>
  <section class="panel"><h3>Move to the shared app</h3><p>Saves one file with every game, the art and scores already found, and your cave. In the shared Game Log, open Extras and choose it. Nothing here changes.</p><a class="button" href="/api/move" download="game-log-move.json">Save the file</a></section>
  <section class="panel" id="gaps"><h3>Fill in the gaps</h3><p><span id="gap-count">Some games are missing details like a rating, price or time played.</span> Go through them one at a time.</p><button data-act="gaps">Start filling in</button></section>
  ${lastImport()}<section class="panel" id="lookups"><h3>Art, genre and Metacritic lookups</h3>${lookupPanel(pending, review)}</section>
  <section class="panel" id="backup" ${state.backup?.on ? '' : 'hidden'}>${backupPanel()}</section>
  <section class="panel"><h3>The reel</h3><p>A one-minute tour of the app, played with your own games.</p><a class="button" href="/reel">Play the reel</a></section>
  <button id="logout">Sign out</button>`}</div>${credit()}`;
}

/* ---------- The shelf ----------
   A swipe on the cases moves one game at most; the slider covers distance. Both set `target`, and the shelf glides to it:
   cases stand edge-out, grow as they near the middle, and the middle one swaps its spine for its cover.
   Every case keeps one fixed size and only moves by transform and clip-path, so no frame needs layout. */
const DRAG = 110, EDGE = 32, FRONT = 240, SMALL = 0.8, GLIDE = 75; // DRAG: finger travel for one game. GLIDE: ms to close about two thirds of the gap
const spine = (e, i) => { const [bg, , on] = inks(e); return `<button class="box" data-spine="${i}" data-id="${e.id}" tabindex="-1" aria-label="${esc(e.title)}" style="--cover:${bg};--on:${on}"><span class="edge" data-p="${esc(e.platform)}">${pic(e.art_url)}<b>${esc(e.title)}</b></span><span class="front">${cover(e)}</span></button>`; };
let shelfAt = {};
function setUpShelf() {
  const shelf = $('#shelf'); if (!shelf) return;
  const boxes = $$('.box', shelf), scrub = $('#scrub'), year = homeYear().y, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const last = boxes.length - 1, limit = i => Math.min(last, Math.max(0, i)), drawn = new Set();
  let W = shelf.clientWidth, target = 0, pos = 0, frame = 0, before = 0, shown = -1, dragging = false;
  const paint = () => {
    const near = Math.round(pos), reach = Math.ceil(W / (EDGE * SMALL)) + 1, from = limit(near - reach), to = limit(near + reach), at = [], mid = []; let x = 0;
    for (let i = from; i <= to; i++) {
      const d = Math.abs(i - pos), t = Math.max(0, 1 - d), scale = SMALL + (1 - SMALL) * Math.exp(-(d * d) / 5), open = t * t * (3 - 2 * t), w = (EDGE + (FRONT - EDGE) * open) * scale;
      at[i] = [x - EDGE * open * scale, scale, EDGE * open, FRONT * (1 - open)]; mid[i] = x + w / 2; x += w + 3;
    }
    const a = Math.floor(pos), b = Math.min(a + 1, to), width = x - 3, side = 16;
    let shift = W / 2 - mid[a] - (mid[b] - mid[a]) * (pos - a);
    if (from === 0 && to === last && width < W - side * 2) shift = (W - width) / 2; // a short year sits in the middle
    else if (from === 0 && shift > side) shift = side; // no bare shelf at either end
    else if (to === last && shift + width < W - side) shift = W - side - width;
    for (const i of drawn) if (i < from || i > to) { boxes[i].style.visibility = 'hidden'; drawn.delete(i); }
    for (let i = from; i <= to; i++) {
      const [left, scale, spineCut, coverCut] = at[i], css = boxes[i].style;
      css.transform = `translate3d(${(left + shift).toFixed(2)}px,0,0) scale(${scale.toFixed(4)})`;
      css.clipPath = `inset(0 ${coverCut.toFixed(1)}px 0 ${spineCut.toFixed(1)}px round 4px 4px 2px 2px)`;
      if (!drawn.has(i)) { css.visibility = 'visible'; drawn.add(i); }
    }
    if (!dragging) scrub.value = pos;
    if (near !== shown) {
      shown = near; shelfAt = { year, id: +boxes[near].dataset.id }; const e = find(shelfAt.id);
      scrub.setAttribute('aria-valuetext', `${e.title}, ${label(e)}${e.rating == null ? '' : `, rated ${e.rating}`}`);
    }
  };
  const tick = now => {
    frame = 0; if (!shelf.isConnected) return;
    const gap = target - pos, ms = Math.min(50, now - before || 16); before = now;
    pos = calm.matches || Math.abs(gap) < 0.002 ? target : pos + gap * (1 - Math.exp(-ms / GLIDE));
    paint();
    if (pos !== target) frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (!frame) { before = 0; frame = requestAnimationFrame(tick); } };
  const go = i => { target = limit(i); wake(); };
  // one swipe, one game: however far or fast the finger goes, it can only reach the neighbour
  let touch = null, swiped = false;
  shelf.addEventListener('pointerdown', ev => { if (ev.button || !ev.isPrimary) return; swiped = false; touch = { id: ev.pointerId, x: ev.clientX, base: Math.round(target) }; });
  shelf.addEventListener('pointermove', ev => {
    if (ev.pointerId !== touch?.id) return;
    const dx = ev.clientX - touch.x;
    if (!swiped) { if (Math.abs(dx) < 7) return; swiped = true; shelf.setPointerCapture(ev.pointerId); }
    go(touch.base + Math.max(-1, Math.min(1, -dx / DRAG)));
  });
  const lift = ev => {
    if (ev.pointerId !== touch?.id) return;
    const dx = ev.clientX - touch.x, { base } = touch; touch = null;
    if (swiped) go(ev.type === 'pointerup' && Math.abs(dx) > 22 ? base - Math.sign(dx) : base);
  };
  shelf.addEventListener('pointerup', lift); shelf.addEventListener('pointercancel', lift);
  shelf.addEventListener('dragstart', ev => ev.preventDefault());
  let wheeled = 0, resting; // trackpads: one game per flick, ready again once the flick dies down
  shelf.addEventListener('wheel', ev => {
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
    ev.preventDefault(); clearTimeout(resting); resting = setTimeout(() => { wheeled = 0; }, 140);
    if (wheeled === null) return;
    wheeled += ev.deltaX; if (Math.abs(wheeled) > 20) { go(Math.round(target) + Math.sign(wheeled)); wheeled = null; }
  }, { passive: false });
  scrub.addEventListener('input', () => { dragging = true; go(+scrub.value); });
  scrub.addEventListener('change', () => { go(Math.round(scrub.value)); dragging = false; });
  scrub.addEventListener('keydown', ev => { if (ev.key === 'Enter') { detail(shelfAt.id); return; } const at = Math.round(target), to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - 10, PageUp: at + 10, Home: 0, End: boxes.length - 1 }[ev.key]; if (to == null) return; ev.preventDefault(); go(to); });
  shelf.addEventListener('click', ev => { const b = ev.target.closest('.box'); if (!b || swiped) return; const i = +b.dataset.spine; if (i === shown) detail(+b.dataset.id); else go(i); });
  shelfWatch?.disconnect(); shelfWatch = new ResizeObserver(() => { W = shelf.clientWidth; wake(); }); shelfWatch.observe(shelf);
  const back = shelfAt.year === year ? boxes.findIndex(b => +b.dataset.id === shelfAt.id) : -1;
  go(back < 0 ? last : back); pos = target; paint();
}
let shelfWatch;
const fillText = n => `Finding art and scores: ${n} ${n === 1 ? 'game' : 'games'} to go`;
function lookupPanel(pending, review) {
  const done = state.entries.length - pending;
  return `${pending ? `<progress max="${state.entries.length}" value="${done}"></progress><p>${done} of ${state.entries.length} games looked up. This runs by itself, even with the app closed.</p>` : '<p>Every game has been looked up. New ones are done as you add them, and gaps are rechecked every two weeks.</p>'}
  ${review.length ? `<p>${review.length} to check. These are best guesses, or games with no close match:</p><ul class="list">${review.slice(0, 40).map(e => `<li><button class="plain" style="text-align:start" data-match="${e.id}">${esc(e.title)}</button></li>`).join('')}</ul>` : ''}
  ${state.scoresLeft ? `<p>Metacritic scores: ${plural(state.scoresLeft, 'game')} without one, being checked against Wikipedia. Not every game has one.</p>` : ''}${state.beat?.on ? (state.beat.error ? `<p class="err">Times to beat: ${esc(state.beat.error)}</p>` : state.beat.left ? `<p id="beat">Times to beat: ${plural(state.beat.left, 'game')} still to look up. Not every game has one.</p>` : '') : ''}
  ${state.rawg ? '' : '<p class="soft small">Only Steam is connected, so Switch and PlayStation exclusives will be missing. Add a RAWG key to cover them.</p>'}`;
}
/** Light up the tab and slide the pill to it. */
function markTab() {
  const bar = $('#tabs'), all = [...bar.querySelectorAll('button')], first = bar.hidden;
  bar.hidden = false;
  for (const b of all) if (b.dataset.tab === state.tab && !$('#add').classList.contains('go')) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  const pill = $('.pill', bar); if (first) pill.style.transition = 'none'; // arrive in place, don't slide in
  pill.style.setProperty('--at', all.findIndex(b => b.dataset.tab === state.tab));
  if (first) { pill.offsetWidth; pill.style.transition = ''; }
}
function draw() {
  markTab();
  $('#view').innerHTML = { home: homeScreen, library: libraryScreen, backlog: backlogScreen, stats: statsScreen }[state.tab]();
  document.body.dataset.tab = state.tab;
  const y = reviewYear(); $('#tabs [data-tab=stats]').classList.toggle('news', !!y && !reviewSeen(y));
  if (state.tab === 'home') setUpShelf(); else if (state.tab === 'stats') { fillTimes(); fillScores(); if (!state.extras) stats().ready(); else countGaps(); }
  paintTop();
}
function loginScreen(error = '') {
  $('#tabs').hidden = true;
  $('#view').innerHTML = `<form class="login" id="login"><h1>Game log</h1><label class="field">Password<input id="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required></label><label style="display:flex;gap:10px;align-items:center"><input id="reveal" type="checkbox" style="width:22px;min-height:22px;flex:none">Show password</label>${error ? `<p class="err">${esc(error)}</p>` : ''}<button class="primary">Sign in</button></form>`;
}

/* ---------- One game ---------- */
const sheet = $('#sheet');
const docked = () => sheet.open && sheet.classList.contains('dock');
/** Pages open over everything. On a phone the Add form is docked: it opens behind the menu, which stays usable. */
const show = (html, dock = false) => {
  sheet.innerHTML = html;
  if (docked() && !dock) { sheet.classList.remove('dock', 'rise', 'drop'); sheet.close(); }
  if (!sheet.open) { sheet.classList.toggle('dock', dock); $('#view').inert = dock; if (dock) sheet.show(); else sheet.showModal(); }
  sheet.scrollTop = 0; paintTop();
};
const bar = (title, close = 'Close') => `<div class="bar"><h3 id="sheet-title">${title}</h3><button data-close>${close}</button></div>`;
function detail(id, busy, message = '') {
  const e = find(id), fact = (dt, dd) => (dd ? `<div><dt>${dt}</dt><dd>${dd}</dd></div>` : '');
  const mcLink = url(e.metacritic_url) || `https://www.metacritic.com/search/${encodeURIComponent(e.lookup || e.title)}/`;
  show(`${bar(busy ? 'Logged. Looking it up…' : label(e))}<div class="body" data-id="${id}">${cover(e, busy)}
  <h2>${esc(e.title)}</h2>${message ? `<p class="err">${esc(message)}</p>` : ''}
  <div class="big">${e.status === 'backlog' && e.rating == null ? '' : `<span>${scoreBox(e.rating)}You</span>`}<span><span class="mc">${e.metacritic ?? (busy ? '…' : '–')}</span><a href="${mcLink}" target="_blank" rel="noopener">Metacritic</a></span></div>
  ${e.genres.length ? `<div class="tags">${e.genres.map(g => `<span>${esc(g)}</span>`).join('')}</div>` : ''}
  <dl class="facts">${fact('Started', nice(e.started, e.precision) || e.start_year)}${fact('Finished', nice(e.finished, e.precision))}${fact('Hours', e.hours && Math.round(e.hours * 10) / 10)}${fact(e.status === 'backlog' && !e.owned ? 'Price' : 'Paid', e.price != null && `$${e.price.toFixed(2)} CAD`)}${fact('Released', nice(e.released))}${fact('Time to beat', e.hltb && `${e.hltb} h`)}${e.status === 'backlog' ? `${fact('Steam price', state.prices?.[e.id] != null && state.prices[e.id] !== e.price && (state.prices[e.id] ? `$${state.prices[e.id].toFixed(2)} CAD` : 'Free'))}${fact('Cost per hour', rate(e).replace(' an hour', ''))}` : ''}${fact('Played via', e.gamepass && 'Game Pass')}${fact('Extras', [e.completed && '100%', e.replay && 'Replay'].filter(Boolean).join(', '))}</dl>
  ${e.status === 'backlog' && !e.hltb && !unreleased(e) ? `<p class="soft">${!state.beat?.on ? 'No time to beat yet.' : state.beat.none?.includes(e.id) ? 'IGDB doesn’t have a time to beat for this one. The app checks again each month.' : 'Still looking for a time to beat.'} <a href="https://howlongtobeat.com/?q=${encodeURIComponent(e.lookup || e.title)}" target="_blank" rel="noopener">Check HowLongToBeat</a>, then add it under Edit.</p>` : ''}
  ${e.notes ? `<p class="notes">${esc(e.notes)}</p>` : ''}
  ${(past => (past.length ? `<div class="links"><b>${e.status === 'backlog' ? 'Played before' : 'Other times you played it'}</b>${past.map(p => `<button class="plain" data-open="${p.id}">${history(p)}${p.rating == null ? '' : `, rated ${p.rating}`}</button>`).join('')}</div>` : ''))(playedBefore(e))}
  ${e.status !== 'backlog' && inBacklog(e) ? `<div class="links"><b>Also in your backlog</b><button class="plain" data-open="${inBacklog(e).id}">Open the backlog entry</button></div>` : ''}
  <div class="picks">${e.status === 'backlog' ? '<button class="primary" data-act="start">Start playing</button>' : ''}${e.status === 'playing' ? '<button class="primary" data-quick="finished">Finished</button><button data-quick="bounced">Bounced</button>' : ''}${e.status === 'ongoing' ? `<button class="primary" data-quick="${e.paused ? 'resume' : 'pause'}">${e.paused ? 'Pick back up' : 'Pause'}</button>` : ''}<button data-act="edit">Edit</button><button data-act="match">${e.match_state === 'matched' ? 'Wrong game?' : 'Find art and score'}</button>${e.status === 'backlog' && !busy ? '<button class="danger" data-act="delete">Remove from backlog</button>' : ''}</div></div>`);
}
const hit = (g, i, on) => `<button type="button" class="hit" data-hit="${i}" aria-pressed="${!!on}"><span class="thumb">${url(g.art) ? `<img src="${url(g.art)}" alt="">` : ''}</span><span><b>${esc(g.name)}</b><br><span class="soft small">${esc([g.released?.slice(0, 4), g.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ') || g.platforms.slice(0, 3).join(', '))}</span></span>${g.metacritic ? `<span class="mc">${g.metacritic}</span>` : '<span></span>'}</button>`;

/* ---------- Wrapping up a game: rating and hours, nothing else ---------- */
function wrapUp(id, status) {
  const e = find(id), whole = e.rating == null ? null : Math.floor(e.rating), done = status === 'finished';
  show(`${bar(done ? 'Finished!' : 'Bounced', 'Cancel')}<form class="body" id="wrap" data-id="${id}" data-status="${status}" novalidate>
  <h2>${esc(e.title)}</h2>
  <fieldset><legend>Your rating</legend><div class="rate">${Array.from({ length: 10 }, (_, i) => `<label><input type="radio" name="whole" value="${i + 1}" ${whole === i + 1 ? 'checked' : ''}>${i + 1}</label>`).join('')}</div>
  <div class="picks" style="margin-top:8px"><label><input type="checkbox" name="half" ${e.rating != null && e.rating % 1 >= 0.25 ? 'checked' : ''}>Add a half</label></div></fieldset>
  ${input('hours', 'Hours played', e.hours && Math.round(e.hours * 10) / 10, 'type="number" min="0" step="any" inputmode="decimal"')}
  ${done ? `${input('finished', 'Finished on', today(), 'type="date"')}<div class="picks">${box('completed', 'Got 100%', e.completed)}</div>` : ''}
  <p class="err" id="wrap-error" role="alert"></p><button class="primary">Save</button><p class="soft small">Rating and hours are optional. You can add them later.</p></form>`);
}
async function saveWrap(f) {
  const id = +f.dataset.id, status = f.dataset.status, old = find(id), whole = f.whole.value, error = $('#wrap-error'), button = $('button.primary', f);
  const rating = whole ? Math.min(10, +whole + (f.half.checked ? 0.5 : 0)) : null, e = { status, paused: 0 };
  if (!f.checkValidity()) { error.textContent = 'Check the hours and date.'; return; }
  if (rating !== null) e.rating = rating;
  if (f.hours.value !== '') e.hours = +f.hours.value;
  if (status === 'finished') {
    if (!f.finished.value) { error.textContent = 'Pick the day you finished.'; return; }
    if (old.started && f.finished.value < old.started) { error.textContent = `That’s before you started it, on ${nice(old.started)}.`; return; }
    if (old.precision === 'year') Object.assign(e, { started: null, start_year: when(old).slice(0, 4) || null, precision: 'day' });
    Object.assign(e, { finished: f.finished.value, completed: f.completed.checked ? 1 : 0 });
  }
  button.disabled = true; error.textContent = '';
  try { put(await api.save(id, e)); draw(); sheet.close(); toast(status === 'finished' ? 'Finished. Nice one.' : 'Marked as bounced'); }
  catch (err) { error.textContent = err.message; button.disabled = false; }
}

/* ---------- Search box shared by Add and Wrong game? ---------- */
let found = [], picked = null, searchTimer, searchRun = 0;
function searchSoon(q, delay = 350) {
  clearTimeout(searchTimer); const run = ++searchRun; picked = null;
  if (q.trim().length < 2) { found = []; drawFound(''); suggestPrice(); return; }
  searchTimer = setTimeout(async () => {
    drawFound('Searching…');
    try { const r = await api.search(q.trim()); if (run !== searchRun) return; found = r.results; drawFound(found.length ? '' : 'No match found. You can still log it.'); suggestPrice(); }
    catch (e) { if (run === searchRun) { found = []; drawFound(`${e.message} You can still log it.`); } }
  }, delay);
}
/** While adding: fill in Steam's full price once it's clear which game this is. Never over a price you typed, and not when it cost nothing extra. */
const priceTags = new Map(); // name or Steam id -> promise of a price
async function suggestPrice() {
  const f = $('#entry'), note = $('#price-note'); if (!note || f.price.dataset.mine) return;
  const same = found.find(g => nameKey(g.name) === nameKey(f.title.value)), g = picked ?? same, as = g && { ...g, title: g.name, match_state: 'matched' };
  const set = (price, why = '') => { f.price.value = price ?? ''; note.textContent = why; note.hidden = !why; };
  if (!g || f.gamepass.checked || f.replay.checked || playedBefore(as).length) return set(null);
  const back = inBacklog(as); if (back?.price != null) return set(back.price, 'The price on your backlog entry.');
  const key = String(g.steam_id ?? g.name); if (!priceTags.has(key)) priceTags.set(key, live.call(`price?${new URLSearchParams({ name: g.name, ...(g.steam_id ? { steam_id: g.steam_id } : {}), ...(g.released ? { released: g.released } : {}) })}`).then(r => r.price).catch(() => { priceTags.delete(key); return null; }));
  const price = await priceTags.get(key), now = picked ?? found.find(x => nameKey(x.name) === nameKey(f.title.value));
  if (!f.isConnected || f.price.dataset.mine || now !== g || f.gamepass.checked || f.replay.checked) return;
  set(price, price == null ? '' : !price ? 'Free on Steam.' : f.status.value === 'backlog' && !f.owned.checked ? 'Steam’s full price in Canadian dollars. Used for cost per hour, and not counted as spent while it’s in your backlog.' : 'Steam’s full price in Canadian dollars. Change it if you paid something else.');
}
function drawFound(msg) { const box = $('#found'); if (box) box.innerHTML = msg ? `<p class="soft">${esc(msg)}</p>` : (picked ? [hit(picked, found.indexOf(picked), true)] : found.slice(0, 5).map((g, i) => hit(g, i))).join('') + (picked ? '<button type="button" class="plain" id="unpick" style="justify-self:start">Pick a different one</button>' : ''); }
function matchSheet(id, results) {
  const e = find(id); found = results ?? []; picked = null;
  show(`${bar('Pick the right game')}<div class="body" id="matcher" data-id="${id}"><label class="field">Search for<input id="find" type="search" value="${esc(e.lookup || e.title)}"></label><div id="found" class="found"></div>${e.match_state === 'review' && (e.art_url || e.metacritic) ? `<button data-act="confirm">Keep what it has now</button>` : ''}${e.match_state === 'pending' ? '' : '<button data-act="none">None of these</button>'}<p class="soft small">Picking a game replaces the art, genre and Metacritic score. “None of these” leaves those blank for you to fill in. Your rating, dates and notes always stay.</p></div>`);
  if (found.length) drawFound(''); else searchSoon(e.lookup || e.title, 0);
}

/* ---------- Add and edit ---------- */
const radio = (name, list, value) => `<div class="picks">${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}>${l}</label>`).join('')}</div>`;
const box = (name, label, on) => `<label><input type="checkbox" name="${name}" ${on ? 'checked' : ''}>${label}</label>`;
const input = (name, label, value, attrs) => `<label class="field">${label}<input name="${name}" id="i-${name}" value="${esc(value)}" ${attrs}></label>`;
/** The + turns into a controller while the form slides up behind the menu. No keyboard until a field is tapped.
    Leaving by the menu cancels. */
function addGame(button) {
  if (sheet.matches('.rise, .drop')) return; // still moving
  if (docked()) return closeAdd();
  if (!still()) sheet.classList.add('rise');
  form(null);
  if (docked()) { button.classList.add('go'); markTab(); }
}
function closeAdd() {
  if (sheet.classList.contains('drop')) return;
  $('#add').classList.remove('go'); sheet.classList.remove('rise'); markTab();
  if (still()) return sheet.close();
  sheet.classList.add('drop'); setTimeout(() => { if (docked()) sheet.close(); }, 240);
}
sheet.addEventListener('animationend', e => { if (e.target === sheet) sheet.classList.remove('rise'); });
sheet.addEventListener('close', () => {
  if (docked()) return;
  sheet.classList.remove('rise', 'drop', 'dock'); $('#add').classList.remove('go'); $('#view').inert = false; if (state.entries) markTab(); paintTop();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && docked()) closeAdd(); });
function form(id, preset = {}) {
  const adding = id == null, e = { status: state.tab === 'backlog' ? 'backlog' : 'playing', started: today(), platform: localGet('platform')?.replace(/^PS$/, 'PlayStation').replace(/^Switch$/, 'Nintendo Switch') ?? 'Xbox', genres: [], owned: 1, precision: 'day', ...(adding ? {} : find(id)), ...preset };
  found = []; picked = null; ++searchRun;
  const more = `${input('genres', 'Genres', e.genres.join(', '), 'placeholder="Action, RPG"')}<div class="two">${input('metacritic', 'Metacritic', e.metacritic, 'type="number" min="0" max="100" inputmode="numeric"')}${input('hltb', 'Time to beat (h)', e.hltb, 'type="number" min="0" step="any" inputmode="decimal"')}</div>${input('art_url', 'Art link', e.art_url, 'type="url" placeholder="https://…"')}`;
  show(`${adding ? '<div class="bar trio"><button data-close>Cancel</button><h3 id="sheet-title">Add a game</h3><button class="primary" form="entry">Log it</button><p class="err" id="form-error" role="alert"></p></div>' : bar('Edit', 'Cancel')}<form class="body" id="entry" data-id="${id ?? ''}" data-precision="${e.precision}" novalidate>
  ${input('title', 'Game', e.title, `required maxlength="200" autocomplete="off"`)}${adding && !api.preview ? '<p class="soft small imp-link">Adding a lot? <button type="button" class="plain" data-act="import">Import a list</button></p>' : ''}${adding ? '<div id="found" class="found"></div><div id="linked"></div>' : ''}
  <fieldset><legend>Status</legend>${radio('status', [['playing', 'Playing'], ['finished', 'Finished'], ['bounced', 'Bounced'], ['ongoing', 'Ongoing'], ...(e.status === 'played' ? [['played', 'Played']] : []), ['backlog', 'Backlog']], e.status)}<p class="soft small" style="margin-top:6px">Ongoing is for live games with no real ending.</p></fieldset>
  <fieldset><legend>Platform</legend>${radio('platform', (e.platform && !PLATFORMS.includes(e.platform) ? [...PLATFORMS, e.platform] : PLATFORMS).map(p => [p, p]), e.platform)}</fieldset>
  <div class="two" data-when="log">${input('started', 'Started', e.precision === 'year' ? '' : e.started, 'type="date"')}${input('finished', 'Finished', e.precision === 'year' ? '' : e.finished, 'type="date"')}</div>
  ${e.precision === 'year' ? '' : `<div id="only-year">${input('start_year', 'Don’t know the day? Just the year you started', e.start_year, 'type="number" min="1980" max="2100" inputmode="numeric" placeholder="2025"')}</div>`}${e.precision === 'year' ? `<p class="soft small" data-when="log">Only the year is known: ${when(e).slice(0, 4)}. Add dates here if you find them.</p>` : ''}<div class="two" id="result" data-when="log">${input('rating', 'Your rating /10', e.rating, 'type="number" min="0" max="10" step="any" inputmode="decimal"')}${input('hours', 'Hours played', e.hours, 'type="number" min="0" step="any" inputmode="decimal"')}</div>
  ${input('price', 'Price paid (CAD)', e.price, 'type="number" min="0" step="any" inputmode="decimal" placeholder="Leave blank if free or Game Pass"')}${adding ? '<p class="soft small" id="price-note" role="status" hidden></p>' : ''}
  <fieldset><legend>Extras</legend><div class="picks">${box('gamepass', 'Game Pass', e.gamepass)}${box('completed', '100%', e.completed)}${box('replay', 'Replay', e.replay)}${box('owned', 'Owned', e.owned)}</div></fieldset>
  <label class="field">Notes<textarea name="notes" id="i-notes">${esc(e.notes)}</textarea></label>${adding ? '' : more}
  ${adding ? '' : `<button type="button" class="plain danger" data-act="delete">${e.status === 'backlog' ? 'Remove from backlog' : 'Delete this entry'}</button><div class="savebar"><p class="err" id="form-error" role="alert"></p><button class="primary">Save</button></div>`}</form>`, adding && matchMedia('(max-width:699px)').matches);
  statusFields();
}
const localGet = k => { try { return localStorage.getItem(`gl-${k}`); } catch { return null; } };
const localSet = (k, v) => { try { localStorage.setItem(`gl-${k}`, v); } catch {} };
/** While adding: say so when the game is already in the backlog or was played before. */
function drawLink() {
  const box = $('#linked'), f = $('#entry'); if (!box) return;
  const g = picked ? { ...picked, title: picked.name, match_state: 'matched' } : { title: f.title.value }, back = inBacklog(g), past = playedBefore(g)[0], toLog = f.status.value !== 'backlog';
  const key = `${back?.id}|${past?.id}|${toLog}`; if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = back ? `<p class="move"><span><b>${esc(back.title)} is ${toLog ? '' : 'already '}in your backlog.</b>${toLog ? '<br>Logging it moves it to your library.' : ''}</span></p>`
    : past ? `<p class="move"><span>${toLog ? 'You’ve played this before' : '<b>Already in your library</b>'}: ${history(past)}.${toLog ? ' This will be logged as another run.' : ''}</span></p>` : '';
}
/** The year box is only useful while there's no start date. */
function yearOnly() { const f = $('#entry'), box = $('#only-year'); if (box) box.hidden = f.status.value === 'backlog' || !!f.started.value; }
function statusFields(changed) {
  const f = $('#entry'), s = f.status.value;
  if (changed && s !== 'backlog' && s !== 'finished' && !f.started.value && find(+f.dataset.id)?.status === 'backlog') f.started.value = today(); // picked up from the backlog
  // once a game is over, rating and hours are what's left to add, so they move up under Status
  const result = $('#result'), over = s === 'finished' || s === 'bounced', home = $('#result-home') ?? Object.assign(document.createElement('i'), { id: 'result-home', hidden: true });
  if (!home.isConnected) result.before(home);
  if (over) $('fieldset', f).after(result); else home.after(result);
  result.classList.toggle('up', over);
  if (changed && over) result.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  drawLink(); yearOnly();
  for (const el of $$('[data-when=log]', f)) el.hidden = s === 'backlog';
  if (changed && s === 'finished' && !f.finished.value) f.finished.value = today();
  if (changed && s !== 'finished' && s !== 'ongoing' && f.dataset.id === '') f.finished.value = '';
}
async function submit(f) {
  const id = f.dataset.id ? +f.dataset.id : null, v = Object.fromEntries(new FormData(f)), button = $('button.primary', sheet), error = $('#form-error');
  const n = k => (v[k] === '' || v[k] == null ? null : Number(v[k]));
  const e = { title: v.title.trim(), status: v.status, platform: v.platform ?? null, started: v.started || null, finished: v.finished || null, rating: n('rating'), hours: n('hours'), price: n('price'), notes: v.notes };
  for (const k of ['gamepass', 'completed', 'replay', 'owned']) e[k] = k in v ? 1 : 0;
  e.start_year = e.started || !v.start_year || e.status === 'backlog' ? null : v.start_year;
  if (e.status === 'backlog') Object.assign(e, { started: null, finished: null, rating: null, hours: null });
  if (id != null) {
    Object.assign(e, { genres: v.genres.split(',').map(s => s.trim()).filter(Boolean), metacritic: n('metacritic'), hltb: n('hltb'), art_url: v.art_url.trim() || null });
    const old = find(id);
    if (old.precision === 'year' && e.status !== 'backlog') {
      if (e.started || e.finished) { e.precision = 'day'; if (!e.started) e.start_year = when(old).slice(0, 4); }
      else { const kept = old.started ?? old.finished; e.started = kept; e.finished = e.status === 'finished' ? kept : null; }
    }
    if (old.precision === 'month' && (e.started !== old.started || e.finished !== old.finished)) e.precision = 'day';
    if (e.title !== old.title) e.lookup = null;
  }
  const pick = picked ?? null, asked = pick ? { ...pick, title: pick.name, match_state: 'matched' } : { ...(id == null ? {} : find(id)), title: e.title };
  const intoBacklog = e.status === 'backlog' && (id == null || find(id).status !== 'backlog'); // a game is in the backlog or the library, never both
  const clash = !e.title || !intoBacklog ? '' : inBacklog(asked) ? 'That’s already in your backlog.' : playedBefore(asked).length ? 'That’s already in your library, so it can’t go in the backlog too.' : '';
  const bad = clash ? clash : !e.title ? 'Give the game a name.' : !f.checkValidity() ? 'One of the numbers or dates isn’t valid.' : e.started && e.finished && e.finished < e.started ? 'The finish date is before the start date.' : e.start_year && e.finished && e.finished.slice(0, 4) < e.start_year ? 'The finish date is before the year you started.' : '';
  if (id != null && e.status !== 'ongoing') e.paused = 0;
  if (bad) { error.textContent = bad; return; }
  button.disabled = true; error.textContent = '';
  let saved;
  const back = id == null && e.status !== 'backlog' ? inBacklog(asked) : null;
  if (back) { // move the backlog entry over, keeping its art, score and anything left blank here
    const { title, ...now } = e; if (now.price == null) delete now.price;
    now.notes = [back.notes, now.notes.trim()].filter(Boolean).join('\n');
    try { saved = put(await api.save(back.id, now)); } catch (err) { error.textContent = err.message; button.disabled = false; return; }
    if (e.platform) localSet('platform', e.platform);
    draw();
    if (pick && back.match_state !== 'matched') await lookUp(back.id, pick); else detail(back.id);
    toast('Moved from your backlog'); return;
  }
  if (id == null && pick) e.title = pick.name;
  try { saved = put(id == null ? await api.create(e) : await api.save(id, e)); } catch (err) { error.textContent = err.message; button.disabled = false; return; }
  if (e.platform) localSet('platform', e.platform);
  draw();
  if (id != null) { detail(id); toast('Saved'); return; }
  await lookUp(saved.id, pick);
}
/** A backlog game logged without a price gets Steam's right away, instead of waiting for the next check. */
async function priceNow(e) {
  if (api.preview || e.status !== 'backlog' || e.price != null || (unreleased(e) && !e.steam_id) || state.prices?.[e.id] != null) return;
  const r = await live.call(`price?${new URLSearchParams({ name: e.lookup || e.title, ...(e.steam_id ? { steam_id: e.steam_id } : {}), ...(e.released ? { released: e.released } : {}) })}`).catch(() => null);
  if (r?.price != null) { state.prices[e.id] = r.price; refresh(e); if ($('.body', sheet)?.dataset.id === String(e.id) && !$('#entry')) detail(e.id); }
}
async function lookUp(id, pick) {
  detail(id, true);
  const here = () => sheet.open && $('.body', sheet)?.dataset.id === String(id);
  try {
    const r = await api.match(id, pick ? { rawg_id: pick.rawg_id, steam_id: pick.steam_id, extra: pick.extra } : {});
    put(r.entry); draw(); priceNow(r.entry);
    if (!here()) return;
    if (r.candidates?.length) { matchSheet(id, r.candidates); toast('Logged. Which one is it?'); }
    else if (r.candidates) detail(id, false, 'Logged, but no match turned up. Try another spelling with “Find art and score”.');
    else { detail(id); toast('Logged'); }
  } catch (err) { if (here()) detail(id, false, err.message); }
}

/* ---------- Filling in art and scores ----------
   The server works through the list every minute. While the app is open it helps, newest first, and shows each result. */
function refresh(e) {
  for (const old of $$(`.tile[data-open="${e.id}"]`)) old.outerHTML = (e.status === 'backlog' ? backTile : tile)(e);
  const going = $(`.going[data-open="${e.id}"]`); if (going) going.innerHTML = cover(e);
  const box = $(`.box[data-id="${e.id}"]`);
  if (box) { const t = document.createElement('template'); t.innerHTML = spine(e, box.dataset.spine); box.innerHTML = t.content.firstElementChild.innerHTML; }
  const left = state.entries.filter(x => x.match_state === 'pending').length, note = $('#filling'), panel = $('#lookups');
  if (note) { note.textContent = fillText(left); note.hidden = !left; }
  if (panel) panel.innerHTML = `<h3>Art, genre and Metacritic lookups</h3>${lookupPanel(left, state.entries.filter(x => x.match_state === 'review'))}`;
}
/** The same for missing scores. */
async function fillScores() {
  if (state.scoring || api.preview || !state.scoresLeft) return; state.scoring = true;
  try {
    while (state.entries && state.tab === 'stats' && !document.hidden && state.scoresLeft) {
      const was = state.scoresLeft, r = await live.call('scores', 'POST', {}); state.scoresLeft = r.left;
      for (const [id, n] of Object.entries(r.found)) { const e = find(+id); if (e && e.metacritic == null) e.metacritic = n; }
      drawLookups(); if (r.left >= was) break;
    }
  } catch {} finally { state.scoring = false; }
}
const drawLookups = () => { const panel = $('#lookups'); if (panel) panel.innerHTML = `<h3>Art, genre and Metacritic lookups</h3>${lookupPanel(state.entries.filter(x => x.match_state === 'pending').length, state.entries.filter(x => x.match_state === 'review'))}`; };
/** While Stats is open, look times up from here too, so the count moves as you watch. */
async function fillTimes() {
  if (state.timing || api.preview || !state.beat?.on || !state.beat.left) return; state.timing = true;
  try {
    while (state.entries && state.tab === 'stats' && !document.hidden && state.beat.left) {
      const r = await live.call('times', 'POST', {}); state.beat = r.beat;
      for (const [id, hours] of Object.entries(r.found)) { const e = find(+id); if (e && e.hltb == null) e.hltb = hours; }
      drawLookups(); if (state.beat.error) break;
    }
  } catch {} finally { state.timing = false; }
}
async function fillAll() {
  if (state.fill || api.preview) return;
  state.fill = true; let misses = 0;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (const { id } of state.entries.filter(e => e.match_state === 'pending').sort((a, b) => order(b).localeCompare(order(a)) || b.id - a.id)) {
      if (!state.entries) return;
      while (document.hidden) await pause(2000);
      if (find(id)?.match_state !== 'pending') continue;
      try {
        const r = await api.match(id, { auto: true });
        if (!state.entries || !find(id)) continue;
        put(r.entry); refresh(r.entry); misses = 0;
        if (!r.already) await pause(1300); // Steam slows down callers that rush
      } catch { if (++misses >= 3) return; await pause(15000); } // the server keeps going by itself
    }
    if (state.entries && !sheet.open && !/INPUT|SELECT/.test(document.activeElement?.tagName) && ['home', 'stats'].includes(state.tab)) draw(); // genre mix and totals
  } finally { state.fill = null; }
}

/* ---------- Events ---------- */
document.addEventListener('click', async ev => {
  const t = ev.target.closest('button'); if (!t) return;
  const d = t.dataset, id = +(t.closest('[data-id]')?.dataset.id || 0);
  if (d.tab) { const adding = docked(); if (adding) closeAdd(); if (d.tab === state.tab && state.extras) openTab(d.tab); else if (d.tab === state.tab) { if (!adding) scrollTo({ top: 0, behavior: 'smooth' }); } else openTab(d.tab); }
  else if (t.id === 'add') addGame(t);
  else if (d.open) detail(+d.open);
  else if (d.proof) stats().open(+d.proof);
  else if (d.jump) stats().jump(d.jump);
  else if (d.span) { state.span = d.span; draw(); scrollTo(0, 0); }
  else if (d.act === 'extras') { state.extras = !state.extras; draw(); scrollTo(0, 0); }
  else if (d.match) matchSheet(+d.match);
  else if ('close' in d) { if (docked()) closeAdd(); else sheet.close(); }
  else if (d.year) { state.year = d.year; if (state.tab === 'home') draw(); else openTab('home'); }
  else if (d.act === 'turn') { const { by, up } = sorting(); sortNow(by, !up); }
  else if (d.sort) { state.sort = d.sort; for (const b of $$('[data-sort]')) b.setAttribute('aria-pressed', b === t); $('#results').innerHTML = results(); }
  else if (t.id === 'filters') openFilter();
  else if (d.pick) { state[d.pick] = state[d.pick] === d.value ? '' : d.value; filtered(); }
  else if (t.id === 'clear') { state.status = state.libYear = state.platform = state.genre = ''; filtered(); }
  else if (t.id === 'show') closeFilter();
  else if (t.id === 'owned') { state.owned = !state.owned; t.setAttribute('aria-pressed', state.owned); $('#results').innerHTML = results(); }
  else if (t.id === 'unpick') { picked = null; drawFound(''); drawLink(); suggestPrice(); }
  else if (d.hit) {
    picked = found[+d.hit];
    if ($('#matcher')) { const g = picked; await lookUp(id, g); } else { drawFound(''); drawLink(); suggestPrice(); }
  }
  else if (d.act === 'update') updateNow(t);
  else if ('soon' in d) { state.soon = d.soon; state.q = ''; draw(); scrollTo(0, 0); }
  else if ('console' in d) { localSet('radar-on', d.console); for (const b of $$('[data-console]')) b.setAttribute('aria-pressed', b === t); redrawRadar(); }
  else if ('awaited' in d) { state[recent() ? 'recentBy' : 'awaited'] = d.awaited; for (const b of $$('[data-awaited]')) b.setAttribute('aria-pressed', b === t); redrawRadar(); }
  else if (d.radar) addFromRadar(t);
  else if (d.act === 'import') { t.disabled = true; try { const m = await importer(); if (docked()) { $('#add').classList.remove('go'); } m.open(forImport()); markTab(); } catch { toast('That didn’t load. Check your connection and try again.'); } t.disabled = false; }
  else if (d.act === 'gaps') { t.disabled = true; try { (await gaps()).open(forGaps()); } catch { toast('That didn’t load. Check your connection and try again.'); } t.disabled = false; }
  else if (d.act === 'un-import') (await importer()).undo(forImport(), t, d.stamp);
  else if (d.act === 'quiz') { quiz = { step: 0, at: 0, a: {} }; askNext(); }
  else if (d.answer) { quiz.a[questions()[quiz.step][0]] = d.answer; quiz.step++; askNext(); }
  else if (d.act === 'quiz-back') { quiz.step--; askNext(); }
  else if (d.act === 'quiz-next') { quiz.at++; showPick(); }
  else if (d.act === 'edit') form(id);
  else if (d.act === 'match') matchSheet(id);
  else if (d.act === 'none') { t.disabled = true; try { const e = put((await api.match(id, { none: true })).entry); refresh(e); detail(id); toast('Cleared. Add your own art under Edit.'); } catch (e) { toast(e.message); t.disabled = false; } }
  else if (d.act === 'confirm') { t.disabled = true; try { const e = put((await api.match(id, { confirm: true })).entry); refresh(e); detail(id); } catch (e) { toast(e.message); t.disabled = false; } }
  else if (d.quick === 'finished' || d.quick === 'bounced') wrapUp(id, d.quick);
  else if (d.quick) {
    t.disabled = true;
    try { put(await api.save(id, { paused: d.quick === 'pause' ? 1 : 0 })); draw(); if (sheet.open) detail(id); toast(d.quick === 'pause' ? 'Paused. Pick it back up from its page.' : 'Back in Now playing'); }
    catch (e) { toast(e.message); t.disabled = false; }
  }
  else if ('by' in d) { state.byHours = !!d.by; $('#monthly').innerHTML = monthly(inYear(homeYear().y)); }
  else if (d.act === 'start') { t.disabled = true; try { put(await api.save(id, { status: 'playing', started: today(), owned: 1 })); draw(); detail(id); toast('Moved to your log'); } catch (e) { toast(e.message); t.disabled = false; } }
  else if (d.act === 'backup') {
    t.disabled = true; t.textContent = 'Backing up…';
    try { state.backup = await live.call('backup', 'POST', {}); toast(state.backup.error ? 'That didn’t work' : 'Backed up'); } catch (e) { toast(e.message); }
    if ($('#backup')) $('#backup').innerHTML = backupPanel();
  }
  else if (d.act === 'tidy') {
    t.disabled = true; let gone = 0;
    try {
      for (const e of inBoth()) { // the library entry first takes on what only the backlog one knew
        const kept = playedBefore(e)[0], add = {}, note = /^started, bounced$/i.test(e.notes ?? '') ? '' : e.notes;
        if (kept.hltb == null && e.hltb != null) add.hltb = e.hltb;
        if (note && !(kept.notes ?? '').includes(note)) add.notes = [kept.notes, note].filter(Boolean).join('\n');
        if (Object.keys(add).length) put(await api.save(kept.id, add));
        await api.remove(e.id); state.entries = state.entries.filter(x => x.id !== e.id); gone++;
      }
      toast(`Removed ${gone} from your backlog`);
    } catch (err) { toast(err.message); }
    draw();
  }
  else if (d.act === 'delete') {
    if (!d.sure) { d.sure = 1; t.textContent = find(id)?.status === 'backlog' ? 'Tap again to remove' : 'Tap again to delete for good'; return; }
    const from = find(id)?.status;
    try { await api.remove(id); state.entries = state.entries.filter(e => e.id !== id); sheet.close(); draw(); toast(from === 'backlog' ? 'Removed from your backlog' : 'Deleted'); } catch (e) { toast(e.message); }
  }
  else if (t.id === 'logout') { try { await live.call('logout', 'POST', {}); } catch {} gameLogCopy.clear(); state.entries = null; loginScreen(); }
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'q') { state.q = t.value; $('#results').innerHTML = results(); }
  else if (t.id === 'find' || (t.id === 'i-title' && $('#found'))) { searchSoon(t.value); drawLink(); }
  else if (t.id === 'i-price') { t.dataset.mine = 1; const n = $('#price-note'); if (n) n.hidden = true; }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'lib-sort') { sortNow(ev.target.value, false); return; }
  if (ev.target.id === 'span') { state.span = ev.target.value; draw(); scrollTo(0, 0); if (matchMedia('(pointer:fine)').matches) $('#span')?.focus({ preventScroll: true }); return; // on a phone, focus would open the menu again
  }
  const t = ev.target;
  if (['status', 'gamepass', 'replay', 'owned'].includes(t.name)) suggestPrice();
  if (t.name === 'status') statusFields(true);
  else if (t.id === 'i-started') yearOnly();
  else if (t.id === 'reveal') $('#password').type = t.checked ? 'text' : 'password';
});
document.addEventListener('submit', async ev => {
  ev.preventDefault();
  if (ev.target.id === 'entry') submit(ev.target);
  if (ev.target.id === 'wrap') saveWrap(ev.target);
  if (ev.target.id === 'login') { try { await live.call('login', 'POST', { password: $('#password').value }); start(); } catch (e) { loginScreen(e.message); } }
});
const TABS = ['home', 'library', 'backlog', 'stats'];
/* ---------- Filter sheet ----------
   Slides up over the library, which updates behind it. Closes by the button, a tap outside, or a swipe down. */
const filter = $('#filter'), still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function openFilter() {
  const all = logged(), byCount = f => Object.entries(tally(all, f)).sort((a, b) => b[1] - a[1]).map(([v]) => v);
  const group = (name, key, list) => `<fieldset><legend>${name}</legend><div class="picks">${list.map(v => `<button data-pick="${key}" data-value="${esc(v)}">${esc(key === 'status' ? LABEL[v] : v)}</button>`).join('')}</div></fieldset>`;
  filter.innerHTML = `<div class="tray" tabindex="-1" autofocus><div class="grab"><i></i><h3 id="filter-title">Filter</h3><button id="clear" class="plain">Clear</button></div>
    <div class="groups">${group('Status', 'status', ['playing', 'ongoing', 'finished', 'bounced', 'played'])}${group('Platform', 'platform', [...PLATFORMS, ...byCount(e => (e.platform && !PLATFORMS.includes(e.platform) ? e.platform : null))])}${group('Year', 'libYear', yearsLogged())}${group('Genre', 'genre', byCount(e => e.genres))}</div><div class="foot"><button class="primary" id="show" aria-live="polite"></button></div></div>`;
  markPicks(); filter.showModal(); $('.tray', filter).offsetHeight; filter.classList.add('in');
}
function markPicks() {
  for (const b of $$('[data-pick]', filter)) b.setAttribute('aria-pressed', state[b.dataset.pick] === b.dataset.value);
  const n = libraryList().length; $('#show').textContent = n ? `Show ${plural(n, 'game')}` : 'No games match';
  $('#clear').style.visibility = state.status || state.libYear || state.platform || state.genre ? '' : 'hidden';
}
function filtered() {
  markPicks(); $('#filters').textContent = filterLabel();
  requestAnimationFrame(() => requestAnimationFrame(() => { if (state.tab === 'library') $('#results').innerHTML = results(); })); // the button answers first
}
function closeFilter() {
  const tray = $('.tray', filter); if (!filter.classList.contains('in')) return;
  tray.style.transform = tray.style.transition = ''; filter.classList.remove('in');
  setTimeout(() => filter.close(), still() ? 0 : 280);
}
filter.addEventListener('cancel', ev => { ev.preventDefault(); closeFilter(); });
filter.addEventListener('click', ev => { if (ev.target === filter) closeFilter(); });
{ let from = null, at = 0;
  filter.addEventListener('pointerdown', ev => { if (ev.isPrimary && ev.target.closest('.grab') && !ev.target.closest('button')) { from = ev.clientY; at = ev.timeStamp; $('.grab', filter).setPointerCapture(ev.pointerId); } });
  filter.addEventListener('pointermove', ev => { if (from == null) return; const t = $('.tray', filter); t.style.transition = 'none'; t.style.transform = `translateY(${Math.max(0, ev.clientY - from)}px)`; });
  const drop = ev => {
    if (from == null) return; const down = ev.clientY - from, quick = down > 24 && down / (ev.timeStamp - at) > 0.5, t = $('.tray', filter); from = null;
    t.style.transition = ''; if (ev.type === 'pointerup' && (down > 110 || quick)) closeFilter(); else t.style.transform = '';
  };
  filter.addEventListener('pointerup', drop); filter.addEventListener('pointercancel', drop);
}

let opening = 0;
function openTab(tab, keepHash) {
  state.tab = tab; state.q = ''; state.extras = false; if (!keepHash) location.hash = tab;
  if (!state.entries) return;
  markTab(); const run = ++opening; // the menu answers first, then the screen changes underneath
  requestAnimationFrame(() => requestAnimationFrame(() => { if (run === opening && state.entries) { draw(); scrollTo(0, 0); } }));
}
/* The strip behind the clock and battery: blue while the shelf is up there, the page's own colour otherwise. */
function paintTop() {
  const hero = $('.hero'), blue = !!hero && !sheet.open && hero.getBoundingClientRect().bottom > 4, root = document.documentElement;
  if (root.dataset.top === (blue ? 'blue' : 'page')) return;
  root.dataset.top = blue ? 'blue' : 'page';
  $('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
}
addEventListener('scroll', paintTop, { passive: true });
document.addEventListener('touchstart', () => {}, { passive: true }); // lets iPhone show pressed states
addEventListener('hashchange', () => { const t = location.hash.slice(1) || 'home'; if (TABS.includes(t) && t !== state.tab) openTab(t, true); });
if (TABS.includes(location.hash.slice(1))) state.tab = location.hash.slice(1);
/* ---------- Year in review ----------
   Up from December 1 to January 1. A review year runs from December 1 to the end of November, so it's complete
   the day it appears. A game counts in the year it was started; one with only a year on it counts in that year. */
const ENOUGH = 5; // games a year needs before it has a story
const reviewOf = e => { const y = yearOf(e); return monthOf(e) === 12 ? String(+y + 1) : y; };
const inReview = y => logged().filter(e => when(e) && reviewOf(e) === String(y));
function reviewYear() {
  const [y, m, d] = today().split('-').map(Number), year = m === 12 ? y : m === 1 && d === 1 ? y - 1 : null;
  return year && inReview(year).length >= ENOUGH ? String(year) : null;
}
const reviewSeen = y => localGet(`review-${y}`) === '1';
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-CA')} ${n === 1 ? one : many}`;
const byDate = list => [...list].sort((a, b) => order(a).localeCompare(order(b)) || a.id - b.id);

/** Every game of the year as a strip of its own art. Taller means more hours. */
function strips(list) {
  const most = Math.max(1, ...list.map(e => e.hours ?? 0));
  return byDate(list).map(e => `<i style="--cover:${inks(e)[0]};height:${Math.round(42 + 58 * Math.sqrt((e.hours ?? 0) / most))}%">${pic(e.art_url)}</i>`).join('');
}
function reviewBanner() {
  const y = reviewYear(); if (!y) return '';
  return `<button class="recap" data-review="${y}"><span class="strips" aria-hidden="true">${strips(inReview(y))}</span><span class="recap-text"><b>Your ${y} in review</b><span>${plural(inReview(y).length, 'game')}, December to November</span></span></button>`;
}
function pastReviews() {
  const now = reviewYear(), past = now ? [...new Set(logged().filter(when).map(reviewOf))].filter(y => y < now && inReview(y).length >= ENOUGH).sort().reverse() : [];
  return past.length ? `<section class="wide"><h2>Past years in review</h2><div class="picks">${past.map(y => `<button data-review="${y}">${y}</button>`).join('')}</div></section>` : '';
}

/** The facts a year has to tell. Anything without enough behind it is left out. */
function yearFacts(y) {
  const list = inReview(y), prev = inReview(y - 1).length, hours = Math.round(sum(list, e => e.hours));
  const top = rated(list).sort((a, b) => b.rating - a.rating || (b.hours ?? 0) - (a.hours ?? 0));
  const dated = list.filter(monthOf), months = Object.entries(tally(dated, monthOf)).sort((a, b) => b[1] - a[1]);
  const genres = Object.entries(tally(list, e => e.genres)).sort((a, b) => b[1] - a[1]), tagged = list.filter(e => e.genres.length).length;
  const loved = genres.map(([g]) => { const r = rated(list).filter(e => e.genres.includes(g)); return { g, n: r.length, avg: r.length ? sum(r, e => e.rating) / r.length : 0 }; }).filter(x => x.n >= 3).sort((a, b) => b.avg - a.avg)[0];
  const gaps = list.filter(e => e.rating != null && e.metacritic).map(e => ({ e, gap: e.rating * 10 - e.metacritic })).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const value = list.filter(e => e.price > 0 && e.hours >= 5).sort((a, b) => a.price / a.hours - b.price / b.hours)[0];
  return { y, list, prev, hours, top, rated: top.length, finished: list.filter(e => e.status === 'finished').length, bounced: list.filter(e => e.status === 'bounced').length,
    busiest: dated.length >= ENOUGH && dated.length > list.length * 0.6 && months[0][1] > (months[1]?.[1] ?? 0) ? months[0] : null,
    genres, tagged, loved, longest: list.filter(e => e.hours).sort((a, b) => b.hours - a.hours)[0], gap: gaps[0] && Math.abs(gaps[0].gap) >= 5 ? gaps[0] : null, value };
}
// the art already carries the title, except when it's a picture you pasted in
const big = e => `${cover(e)}${url(e.art_url) && !untitled(e) && !/\/capsule_616x353/.test(e.art_url) ? `<h3>${esc(e.title)}</h3>` : ''}`;
const round1 = n => Math.round(n * 10) / 10;
function reviewSlides(f) {
  const { y } = f, MONTH = n => new Date(2000, n - 1, 1).toLocaleString('en-CA', { month: 'long' });
  const change = f.prev ? f.list.length - f.prev : 0;
  const slide = (tone, html) => `<section class="slide ${tone}"><div>${html}</div></section>`;
  const out = [slide('blue', `<div class="strips tall" aria-hidden="true">${strips(f.list)}</div><h2 class="huge">Your ${y} in review</h2><p>Every game you started from December ${y - 1} to November ${y}. The taller the case, the longer you spent with it.</p>`)];
  out.push(slide('ink', `<p class="lead">You played</p><p class="number">${f.list.length}</p><p class="lead">games${f.finished ? ` and finished ${f.finished} of them` : ''}.</p>${f.bounced ? `<p>${plural(f.bounced, 'game')} didn’t hold you, and that’s fine.</p>` : ''}${change ? `<p>That’s ${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than ${y - 1}.</p>` : ''}`));
  if (f.hours >= 10) out.push(slide('yellow', `<p class="lead">You spent</p><p class="number">${f.hours.toLocaleString('en-CA')}</p><p class="lead">hours playing.</p>${f.hours >= 48 ? `<p>That’s ${Math.round(f.hours / 24)} days, around the clock.</p>` : ''}${f.busiest ? `<p>${MONTH(+f.busiest[0])} was your busiest month, with ${plural(f.busiest[1], 'game')} started.</p>` : ''}`));
  if (f.longest?.hours >= 10) out.push(slide('blue', `<p class="lead">The one you couldn’t put down</p>${big(f.longest)}<p>${Math.round(f.longest.hours)} hours${f.hours ? `, or ${Math.round(f.longest.hours / f.hours * 100)}% of all your playing time` : ''}.</p>`));
  if (f.genres.length && f.tagged >= ENOUGH) out.push(slide('ink', `<p class="lead">You kept coming back to</p><h2 class="huge">${esc(f.genres[0][0])}</h2>${bars(f.genres.slice(0, 5), f.tagged)}${f.loved && f.loved.g !== f.genres[0][0] ? `<p>But you rated ${esc(f.loved.g)} highest, at ${round1(f.loved.avg)} on average.</p>` : ''}${f.tagged < f.list.length ? `<p class="fine">From the ${f.tagged} games with a genre.</p>` : ''}`));
  if (f.gap) { const { e, gap } = f.gap; out.push(slide('yellow', `<p class="lead">${gap > 0 ? 'You saw something the critics didn’t' : 'The critics loved it more than you did'}</p>${big(e)}<p class="versus"><span><b>${e.rating}</b>You</span><span><b>${round1(e.metacritic / 10)}</b>Critics</span></p>`)); }
  if (f.value) out.push(slide('ink', `<p class="lead">Your best value</p>${big(f.value)}<p>${money(f.value.price)} for ${Math.round(f.value.hours)} hours. That’s $${(f.value.price / f.value.hours).toFixed(2)} an hour.</p>`));
  if (f.top.length >= 3) out.push(slide('blue', `<h2>Your top ${Math.min(5, f.top.length)}</h2><ol class="top5">${f.top.slice(0, 5).map(e => `<li>${cover(e)}<b>${esc(e.title)}</b>${scoreBox(e.rating)}</li>`).join('')}</ol><p class="fine">From the ${f.rated} games you rated. Ties go to the one you played longer.</p>`));
  out.push(slide('ink end', `<canvas id="card" width="1080" height="1350" role="img" aria-label="A picture of your ${y}: ${f.list.length} games, ${f.finished} finished, ${f.hours} hours"></canvas><button class="primary" id="share" disabled>Share this</button>`));
  return out;
}

/* ---------- The player: swipe, tap the sides, or use the arrow keys ---------- */
const story = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'story' }));
let card = null;
function openReview(y) {
  const f = yearFacts(y), slides = reviewSlides(f); card = null;
  story.setAttribute('aria-label', `${y} in review`);
  story.innerHTML = `<div class="ticks" aria-hidden="true">${slides.map(() => '<i></i>').join('')}</div><button class="shut" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div class="reel" tabindex="0">${slides.join('')}</div>`;
  story.showModal(); localSet(`review-${y}`, '1');
  const reel = $('.reel', story), mark = () => { const at = Math.round(reel.scrollLeft / reel.clientWidth); $$('.ticks i', story).forEach((t, i) => t.classList.toggle('on', i <= at)); $$('.slide', story).forEach((s, i) => { s.classList.toggle('on', i === at); s.inert = i !== at; if (i === at) story.dataset.tone = s.classList[1]; }); };
  reel.scrollLeft = 0; reel.addEventListener('scroll', mark, { passive: true }); mark(); reel.focus({ preventScroll: true });
  drawCard(f).then(blob => { card = blob && new File([blob], `my-${y}-in-games.png`, { type: 'image/png' }); const b = $('#share'); if (b) b.disabled = !card; }).catch(e => console.error('review picture failed', e));
}
function turn(by) {
  const reel = $('.reel', story); if (!reel) return;
  const at = Math.round(reel.scrollLeft / reel.clientWidth) + by;
  reel.scrollTo({ left: at * reel.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
story.addEventListener('close', () => { story.innerHTML = ''; if (state.entries) draw(); });
story.addEventListener('keydown', ev => { const by = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (by) { ev.preventDefault(); turn(by); } });
story.addEventListener('click', async ev => {
  if (ev.target.closest('.shut')) { story.close(); return; }
  if (ev.target.closest('#share')) {
    if (!card) return;
    if (navigator.canShare?.({ files: [card] })) { try { await navigator.share({ files: [card] }); } catch (e) { if (e.name !== 'AbortError') toast('Sharing didn’t work. Try again.'); } return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(card), download: card.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return;
  }
  if (!ev.target.closest('button')) turn(ev.clientX < innerWidth * 0.3 ? -1 : 1);
});
document.addEventListener('click', ev => { const b = ev.target.closest('[data-review]'); if (b) openReview(b.dataset.review); });

/* ---------- The picture to share ---------- */
const load = src => new Promise(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; setTimeout(() => done(null), 9000); });
async function drawCard(f) {
  const c = $('#card'), g = c.getContext('2d'), W = 1080, H = 1350, pad = 72, list = byDate(f.list);
  const font = (size, weight = 800, stretch = '') => { g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`; if ('fontStretch' in g) g.fontStretch = stretch || 'normal'; };
  // art comes through our own server, or the browser won't let the finished picture be saved
  const art = new Map(), pull = async e => { if (url(e.art_url)) art.set(e.id, await load(`/api/entries/${e.id}/art`)); };
  await Promise.all([document.fonts?.load('800 40px Archivo').catch(() => {}), document.fonts?.load('500 40px Archivo').catch(() => {})]);
  const queue = [...new Set([...f.top.slice(0, 5), ...list])]; await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await pull(queue.shift()); }));
  const [mark, word] = await Promise.all([load('/brand/mark.svg'), load('/brand/word.svg')]);
  if (!c.isConnected) return null;
  const fill = (e, x, y, w, h) => {
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, Math.min(8, w / 5)); g.clip(); g.fillStyle = inks(e)[0]; g.fillRect(x, y, w, h);
    const i = art.get(e.id); if (i) { const s = Math.max(w / i.width, h / i.height); g.drawImage(i, x + (w - i.width * s) / 2, y + (h - i.height * s) / 2, i.width * s, i.height * s); }
    g.restore();
  };
  const fit = (text, max) => { if (g.measureText(text).width <= max) return text; let t = text; while (t && g.measureText(`${t}…`).width > max) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  g.fillStyle = '#1f56d8'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  if (mark) g.drawImage(mark, pad - 6, 52, 76, 76); if (word) g.drawImage(word, pad + 80, 66, 218, 48);
  font(104, 850, 'expanded'); g.fillText(`My ${f.y} in games`, pad, 250, W - pad * 2);
  const gap = Math.max(3, Math.min(8, 160 / list.length)), w = (W - pad * 2 - gap * (list.length - 1)) / list.length, most = Math.max(1, ...list.map(e => e.hours ?? 0));
  list.forEach((e, i) => { const h = 270 * (0.42 + 0.58 * Math.sqrt((e.hours ?? 0) / most)); fill(e, pad + i * (w + gap), 580 - h, w, h); });
  g.fillStyle = '#10131a'; g.fillRect(0, 580, W, 14);
  const nums = [[f.list.length, 'games'], [f.finished, 'finished'], ...(f.hours ? [[f.hours.toLocaleString('en-CA'), 'hours']] : []), ...(f.rated ? [[avg(f.top), 'avg rating']] : [])];
  nums.forEach(([n, l], i) => { const x = pad + i * ((W - pad * 2) / nums.length); g.fillStyle = '#fff'; font(76, 850, 'expanded'); g.fillText(String(n), x, 700); font(30, 500); g.fillText(l, x, 744); });
  const best = f.top.slice(0, 5);
  best.forEach((e, i) => {
    const y = 800 + i * 98; fill(e, pad, y, 144, 82);
    g.fillStyle = '#fff'; font(40, 700); g.fillText(fit(e.title, W - pad * 2 - 144 - 28 - 130), pad + 172, y + 55);
    g.fillStyle = '#ffd21f'; g.beginPath(); g.roundRect(W - pad - 100, y + 12, 100, 58, 10); g.fill(); g.fillStyle = '#15171c'; font(38, 800); g.textAlign = 'center'; g.fillText(String(e.rating), W - pad - 50, y + 55); g.textAlign = 'start';
  });
  return new Promise(done => c.toBlob(done, 'image/png'));
}

/** Put what the server (or this device's copy) says on screen. */
function take(r) { state.entries = r.entries; state.rawg = r.rawg; state.backup = r.backup; state.beat = r.beat; state.scoresLeft = r.scoresLeft ?? 0; state.prices = r.prices ?? {}; state.version = r.version; state.update = r.update; }
async function start() {
  const game = +new URLSearchParams(location.search).get('game'), opened = () => { if (!game || !location.search) return; window.history.replaceState(null, '', `/${location.hash}`); if (find(game)) detail(game); }; // ?game=12 comes from the 3D cave
  const kept = api.preview ? null : gameLogCopy.kept(); if (kept) { take(kept); draw(); opened(); } // on screen at once, then checked
  const edits = state.edits ?? 0;
  try {
    let r = await api.load(); if ((state.edits ?? 0) !== edits) r = await api.load(); // changed something while it was checking
    if (r !== kept && JSON.stringify(r) !== JSON.stringify(kept)) { take(r); if (!kept || !sheet.open) draw(); } opened(); fillAll(); setTimeout(warmUp, 400);
  } catch (e) {
    if (e.status === 401) { state.entries = null; if (sheet.open) sheet.close(); return loginScreen(); }
    if (kept) toast(`${e.message} Showing your last saved copy.`); else if (!$('#login')) $('#view').innerHTML = `<p class="wait">${esc(e.message)}</p>`;
  }
}
start();
}
