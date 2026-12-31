// Filling in the gaps: one game at a time, only the details it's missing. Each answer saves as it's given, so stopping never loses anything.
let app, plan = null, run = null, timer = 0, saving = Promise.resolve();
const KEY = 'gl-gaps', $ = s => app.sheet.querySelector(s), $$ = s => [...app.sheet.querySelectorAll(s)];
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch {} };
const over = e => e.status !== 'backlog' && e.status !== 'playing' && (e.status !== 'ongoing' || !!e.paused), logged = e => e.status !== 'backlog';
/* What can be asked: who it applies to, what counts as missing, and the most a number can be. */
const ASKS = {
  rating: { name: 'Rating', ask: 'Your rating', on: e => over(e), gone: e => e.rating == null, max: 10 },
  hours: { name: 'Time played', ask: 'Hours played', on: e => over(e), gone: e => e.hours == null, max: 50000 },
  price: { name: 'Price', ask: 'What you paid (CAD)', on: e => logged(e) && !e.gamepass, gone: e => e.price == null, max: 10000 },
  finished: { name: 'Finish date', ask: 'When you finished it', on: e => e.status === 'finished', gone: e => !e.finished },
  started: { name: 'Start date', ask: 'When you started it', on: logged, gone: e => !e.started && !e.start_year },
  platform: { name: 'Console', ask: 'What you play it on', on: () => true, gone: e => !e.platform },
  metacritic: { name: 'Metacritic', ask: 'Metacritic score', on: () => true, gone: e => e.metacritic == null, max: 100, whole: true, off: true },
  hltb: { name: 'Time to beat', ask: 'Hours to beat', on: () => true, gone: e => e.hltb == null, max: 5000, off: true },
};
const unknown = (e, k) => plan.no[e.id]?.includes(k), lacks = (e, k) => ASKS[k].on(e) && ASKS[k].gone(e) && !unknown(e, k);
const inScope = e => (plan.where === 'backlog' ? !logged(e) : logged(e) && (!plan.where || app.yearOf(e) === plan.where));
const missing = e => plan.asks.filter(k => lacks(e, k));
/** How many games have something to ask about, for the button in Extras. */
export function count(a) { app = a; load(); plan = { ...plan, where: '', asks: Object.keys(ASKS).filter(k => !ASKS[k].off) }; return app.state.entries.filter(e => inScope(e) && missing(e).length).length; }
function load() { let old = null; try { old = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch {} plan = { asks: Object.keys(ASKS).filter(k => !ASKS[k].off), where: '', no: {}, seen: {}, ...old }; plan.asks = plan.asks.filter(k => ASKS[k]); }

/* ---------- Choosing ---------- */
function start() {
  run = null; const all = app.state.entries.filter(inScope), n = all.filter(e => missing(e).length).length, no = Object.values(plan.no).reduce((t, l) => t + l.length, 0), years = [...new Set(app.state.entries.filter(logged).map(app.yearOf))].filter(y => y !== 'No date').sort().reverse();
  app.show(`${app.bar('Fill in the gaps')}<div class="body gaps"><p>Go through your games one at a time and add what’s missing. Answers save as you go, so stop whenever you like.</p>
  <label class="field">Which games<select id="gap-where">${[['', 'Everything in my library'], ...years.map(y => [y, `Started in ${y}`]), ['backlog', 'My backlog']].map(([v, l]) => `<option value="${v}" ${v === plan.where ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <fieldset><legend>What to ask about</legend><div class="picks">${Object.entries(ASKS).map(([k, a]) => { const c = all.filter(e => lacks(e, k)).length; return `<button data-gap="ask" data-v="${k}" aria-pressed="${plan.asks.includes(k)}" ${c || plan.asks.includes(k) ? '' : 'disabled'}>${a.name} <span>${c}</span></button>`; }).join('')}</div></fieldset>
  <p class="soft small">The numbers are games missing that detail. Metacritic and time to beat usually fill in by themselves. Price isn’t asked for Game Pass games.</p>${no ? `<button class="plain" data-gap="again">Ask again about ${app.plural(no, 'answer')} I didn’t know</button>` : ''}</div>
  <div class="savebar"><button class="primary" data-gap="go" ${n ? '' : 'disabled'}>${n ? `Start, ${app.plural(n, 'game')}` : 'Nothing missing here'}</button></div>`);
}
/* ---------- One game ---------- */
const num = (k, v, more = '') => `<input id="gap-${k}" data-field="${k}" type="number" min="0" max="${ASKS[k].max}" step="any" inputmode="${ASKS[k].whole ? 'numeric' : 'decimal'}" value="${v ?? ''}" ${more}>`;
const chip = (k, v, l, on) => `<button data-gap="set" data-k="${k}" data-v="${app.esc(v)}" aria-pressed="${!!on}">${app.esc(l)}</button>`;
/** Dates are asked for as exactly as the game's other date is known. */
const dated = (e, k) => { const p = e.started || e.finished ? e.precision : 'day', v = e[k] ?? ''; return p === 'year' ? `<input id="gap-${k}" data-field="${k}" data-part="year" type="number" min="1980" max="${app.today().slice(0, 4)}" inputmode="numeric" placeholder="Year" value="${v.slice(0, 4)}">` : p === 'month' ? `<input id="gap-${k}" data-field="${k}" data-part="month" type="month" max="${app.today().slice(0, 7)}" placeholder="YYYY-MM" value="${v.slice(0, 7)}">` : `<input id="gap-${k}" data-field="${k}" data-part="day" type="date" max="${app.today()}" value="${v}">`; };
const control = {
  rating: e => `<div class="rates">${[5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(n => chip('rating', n, n, e.rating === n)).join('')}<button data-gap="other" aria-expanded="false">Other</button></div><div id="gap-other" ${e.rating != null && (e.rating < 5 || e.rating * 2 % 1) ? '' : 'hidden'}>${num('rating', e.rating, 'aria-label="Another rating, out of 10"')}</div>`,
  hours: e => num('hours', e.hours, e.hltb ? `placeholder="Usually about ${e.hltb}"` : ''),
  price: e => { const full = app.state.prices?.[e.id]; return `${num('price', e.price)}<div class="picks">${chip('price', 0, 'Free', e.price === 0)}${chip('gamepass', 1, 'Game Pass', e.gamepass)}${full ? chip('price', full, `Full price, $${full.toFixed(2)}`, e.price === full) : ''}</div>`; },
  finished: e => dated(e, 'finished'), started: e => dated(e, 'started'),
  platform: e => `<div class="picks">${[...new Set([...app.PLATFORMS, ...app.state.entries.map(x => x.platform).filter(Boolean)])].map(p => chip('platform', p, p, e.platform === p)).join('')}</div>`,
  metacritic: e => num('metacritic', e.metacritic), hltb: e => num('hltb', e.hltb),
};
function go() {
  const seen = e => plan.seen[e.id] ?? 0, list = app.state.entries.filter(e => inScope(e) && missing(e).length).sort((a, b) => seen(a) - seen(b) || app.order(b).localeCompare(app.order(a)) || b.id - a.id);
  run = { ids: list.map(e => e.id), at: 0, asked: {}, filled: 0, games: new Set() }; game();
}
function game() {
  clearTimeout(timer); let e; while (run.at < run.ids.length) { e = app.find(run.ids[run.at]); if (e && (run.asked[e.id] ??= missing(e)).length) break; run.at++; e = null; } if (!e) return finish(); // edited or deleted since
  const asked = run.asked[e.id], facts = [app.label(e), e.platform, e.started ? `Started ${app.nice(e.started, e.precision)}` : e.start_year && `Started ${e.start_year}`, e.finished && `Finished ${app.nice(e.finished, e.precision)}`, e.rating != null && `Rated ${e.rating}`, e.hours != null && `${e.hours} h`].filter(Boolean);
  app.show(`${app.bar('Fill in the gaps')}<div class="body gaps" data-game="${e.id}"><div><progress max="${run.ids.length}" value="${run.at}"></progress><p class="soft small">${run.at + 1} of ${run.ids.length}</p></div><div class="gap-game">${app.cover(e)}<div><h2>${app.esc(e.title)}</h2><p class="soft small">${app.esc(facts.join(' · '))}</p></div></div>
  ${asked.map(k => `<section class="gap" id="gap-box-${k}" ${done(e, k) ? 'data-done' : ''}><div class="gap-head"><h3>${control[k] === control.platform ? ASKS[k].ask : `<label for="gap-${k}">${ASKS[k].ask}</label>`}</h3><span class="tick" aria-hidden="true">✓</span><button class="plain" data-gap="dunno" data-k="${k}" aria-pressed="${!!unknown(e, k)}">${unknown(e, k) ? 'Not known' : 'I don’t know'}</button></div>${control[k](e)}<p class="err small" role="alert"></p></section>`).join('')}<p class="visually-hidden" id="gap-said" role="status"></p></div>
  <div class="savebar gap-foot">${run.at ? '<button data-gap="back">Back</button>' : ''}<button class="primary" data-gap="next">${run.at + 1 < run.ids.length ? 'Next' : 'Finish'}</button></div>`);
}
const done = (e, k) => !ASKS[k].gone(e) || (k === 'price' && !!e.gamepass) || !!unknown(e, k), here = () => app.find(+$('[data-game]')?.dataset.game);
/** Save one answer. Saves queue up, so a quick pair can't cross over. */
function save(e, k, change) {
  const err = $(`#gap-box-${k} .err`); err.textContent = '';
  return saving = saving.catch(() => {}).then(async () => {
    try {
      const was = ASKS[k].gone(app.find(e.id)); app.put(await app.call(`entries/${e.id}`, 'PATCH', change)); if (plan.no[e.id]) { plan.no[e.id] = plan.no[e.id].filter(x => x !== k); if (!plan.no[e.id].length) delete plan.no[e.id]; keep(); } if (was) run.filled++; run.games.add(e.id); mark(e.id, k); return true;
    } catch (x) { if (err.isConnected) err.textContent = x.message; return false; }
  });
}
function mark(id, k) {
  const e = here(); if (e?.id !== id) return; const box = $(`#gap-box-${k}`), dunno = unknown(e, k); box.toggleAttribute('data-done', done(e, k)); $('#gap-said').textContent = `${ASKS[k].name} ${dunno ? 'marked as not known' : 'saved'}`;
  const b = box.querySelector('[data-gap=dunno]'); b.setAttribute('aria-pressed', !!dunno); b.textContent = dunno ? 'Not known' : 'I don’t know';
  for (const c of box.querySelectorAll('[data-gap=set]')) c.setAttribute('aria-pressed', !dunno && String(e[c.dataset.k] ?? '') === c.dataset.v); const i = box.querySelector('input'); if (i && document.activeElement !== i && !i.dataset.part) i.value = e[k] ?? '';
  clearTimeout(timer); if (run.asked[id].every(x => done(e, x))) timer = setTimeout(() => { if (here()?.id === id && app.sheet.open) next(); }, 700); // everything's in
}
/** What a typed box holds: nothing new, a change to save, or a reason it can't be. */
function typed(e, i) {
  const k = i.dataset.field, raw = i.value.trim(), part = i.dataset.part, a = ASKS[k]; if (i.validity.badInput) return { bad: 'That isn’t a number.' }; if (!raw) return {};
  if (!part) { const n = Number(raw.replace(',', '.')); if (!(n >= 0 && n <= a.max) || (a.whole && n % 1)) return { bad: k === 'rating' ? 'Ratings go from 0 to 10.' : k === 'metacritic' ? 'Metacritic goes from 0 to 100.' : 'Check that number.' }; return n === e[k] ? {} : { change: { [k]: n } }; }
  const v = part === 'year' ? `${raw}-01-01` : part === 'month' ? `${raw}-01` : raw; if (!/^(19[89]|20\d)\d-\d\d-\d\d$/.test(v)) return { bad: part === 'month' ? 'Write it as a year and month, like 2024-03.' : 'Check that date.' }; if (v === e[k]) return {};
  if (v > app.today()) return { bad: 'That date hasn’t happened yet.' };
  const from = k === 'started' ? v : e.started, to = k === 'finished' ? v : e.finished; if (from && to && (part === 'year' ? to.slice(0, 4) < from.slice(0, 4) : to < from)) return { bad: 'The finish date is before the start date.' }; if (k === 'finished' && !e.started && e.start_year && v.slice(0, 4) < e.start_year) return { bad: 'That’s before the year you started.' };
  return { change: { [k]: part === 'year' && k === 'finished' && e.started?.slice(0, 4) === raw ? e.started : v, precision: part } };
}
async function commit(i) { const e = here(), t = typed(e, i), err = $(`#gap-box-${i.dataset.field} .err`); err.textContent = t.bad ?? ''; if (t.bad) return false; return t.change ? save(e, i.dataset.field, t.change) : true; }
let moving = 0;
function next() { if (Date.now() - moving < 350) return; moving = Date.now(); const e = here(); clearTimeout(timer); if (e) { plan.seen[e.id] = Date.now(); keep(); } run.at++; game(); }
function finish() {
  const left = app.state.entries.filter(e => inScope(e) && missing(e).length).length; app.done();
  app.show(`${app.bar('Fill in the gaps')}<div class="body gaps"><h2>${run.filled ? `${app.plural(run.filled, 'detail')} filled in` : 'That’s the end of the list'}</h2><p>${run.filled ? `Across ${app.plural(run.games.size, 'game')}. ` : ''}${left ? `${app.plural(left, 'game')} you skipped still ${left === 1 ? 'has' : 'have'} something missing.` : 'Nothing’s missing now.'}</p><div class="picks">${left ? '<button data-gap="restart">Choose what to do next</button>' : ''}<button class="primary" data-close>Done</button></div></div>`);
}
/* ---------- Taps ---------- */
async function tap(ev) {
  const t = ev.target.closest('[data-gap]'); if (!t) return; const act = t.dataset.gap, { k, v } = t.dataset;
  if (act === 'ask') { plan.asks = plan.asks.includes(v) ? plan.asks.filter(x => x !== v) : Object.keys(ASKS).filter(x => x === v || plan.asks.includes(x)); keep(); redraw(`[data-v="${v}"]`); }
  else if (act === 'again') { plan.no = {}; keep(); redraw('[data-gap=go]'); } else if (act === 'go') go(); else if (act === 'restart') start();
  else if (act === 'set') save(here(), k === 'gamepass' ? 'price' : k, k === 'gamepass' ? { gamepass: here().gamepass ? 0 : 1 } : { [k]: k === 'platform' ? v : +v });
  else if (act === 'other') { const o = $('#gap-other'); o.hidden = false; t.setAttribute('aria-expanded', 'true'); o.firstElementChild.focus(); }
  else if (act === 'dunno') { const e = here(), l = plan.no[e.id] ?? []; if (l.includes(k)) plan.no[e.id] = l.filter(x => x !== k); else if (ASKS[k].gone(e)) { plan.no[e.id] = [...l, k]; const i = $(`#gap-box-${k} input`); if (i) i.value = ''; $(`#gap-box-${k} .err`).textContent = ''; } if (!plan.no[e.id]?.length) delete plan.no[e.id]; keep(); mark(e.id, k); }
  else if (act === 'back') { clearTimeout(timer); run.at--; while (run.at > 0 && !app.find(run.ids[run.at])) run.at--; game(); }
  else if (act === 'next') { clearTimeout(timer); const id = here().id; t.disabled = true; let ok = true; for (const i of $$('[data-field]')) if (!i.closest('[hidden]') && !await commit(i)) ok = false; if (await saving.catch(() => true) === false) ok = false; saving = Promise.resolve(); // a failed save stops you once, not for good
    if (here()?.id !== id) return; clearTimeout(timer); t.disabled = false; if (ok) next(); else $('.gap .err:not(:empty)')?.scrollIntoView({ block: 'center' }); }
}
const redraw = focus => { const y = app.sheet.scrollTop; start(); app.sheet.scrollTop = y; focus && $(focus)?.focus({ preventScroll: true }); };
function change(ev) { if (ev.target.id === 'gap-where') { plan.where = ev.target.value; keep(); redraw(matchMedia('(pointer:fine)').matches ? '#gap-where' : null); } else if (ev.target.dataset.field && !ev.target.dataset.part) commit(ev.target); }
// iPhone's date wheel reports a change on every spin, so a date waits until its picker is closed
function left(ev) { if (ev.target.dataset?.part && ev.target.isConnected && here()) commit(ev.target); }
let ready = false;
export function open(a) {
  app = a; load(); if (!ready) { ready = true; app.sheet.addEventListener('click', tap); app.sheet.addEventListener('change', change); app.sheet.addEventListener('focusout', left); app.sheet.addEventListener('close', () => { clearTimeout(timer); if (run) { run = null; app.done(); } }); }
  start();
}
