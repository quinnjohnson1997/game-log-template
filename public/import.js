// Importing a list of games. Five steps, each on its own screen: the file, its columns, its words, where the rest go, a last look.
// It's all worked out here in the browser. Nothing is saved until the last button.
import { FIELDS, PLACES, build, consoleOf, dateOrder, decode, guess, hint, parse, placeOf, ratingScale, readDate, readHours, readRating, tallyOf, toEntry } from './import-read.js';

let app, job = null, table = null; // job is what's been decided so far, and survives closing the app; table is the parsed file
const KEY = 'gl-import', $ = s => app.sheet.querySelector(s), CONSOLES = ['Xbox', 'PlayStation', 'Nintendo Switch', 'PC'];
const remember = () => { try { if (job) localStorage.setItem(KEY, JSON.stringify(job)); else localStorage.removeItem(KEY); } catch {} };
const recall = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const option = (v, l, now) => `<option value="${app.esc(v)}" ${v === now ? 'selected' : ''}>${app.esc(l)}</option>`;
const chips = (act, list, now) => `<div class="picks">${list.map(([v, l]) => `<button data-imp="${act}" data-v="${app.esc(v)}" aria-pressed="${v === now}">${app.esc(l)}</button>`).join('')}</div>`;

/* ---------- Working it out ---------- */
const at = field => job.fields.indexOf(field), valuesOf = field => (at(field) < 0 ? [] : table.columns[at(field)].values);
const plan = () => ({ ...job, order: job.order === 'ask' || !job.order ? 'mdy' : job.order });
function games() { // every game in the file, with where it's going
  const made = build(table, plan());
  const kept = new Map(); if (job.past?.length) for (const e of app.state.entries) if (job.past.includes((e.source ?? '').split(':')[1])) { const k = app.nameKey(e.title); kept.set(k, (kept.get(k) ?? 0) + 1); } // saved before the app was closed partway
  made.games = made.games.filter(g => { const k = app.nameKey(g.title), n = kept.get(k) ?? 0; if (n) kept.set(k, n - 1); return !n; });
  for (const g of made.games) { g.said = g.place; g.place = job.over[g.row] ?? g.place; if (g.place === 'ask') g.place = null; } return made;
}
function load(text, name) {
  table = parse(text); const g = guess(table.columns); if (table.rows > 5000) throw new Error('That’s more than 5,000 rows. Split the file up and import it in parts.');
  job = { text: text.length < 1.5e6 ? text : null, name, step: 'columns', fields: g.map(x => x.field), sure: g.map(x => x.sure || g.length === 1), places: {}, consoles: {}, console: '', over: {}, repeats: 'skip', own: true, noughts: true, stamp: Date.now().toString(36) }; settle();
}
/** Work out what the chosen columns need asking about. Called when the columns change. */
function settle() {
  const s = ratingScale(valuesOf('rating')), dates = [...valuesOf('started'), ...valuesOf('finished')], h = valuesOf('hours').map(v => readHours(v)).filter(n => n > 0).sort((a, b) => a - b), head = at('hours') >= 0 ? table.columns[at('hours')].name : '';
  job.of = s.of; job.askScale = s.asks && !s.sure; job.order = dateOrder(dates); job.askOrder = job.order === 'ask'; if (job.askOrder) job.order = /^en-(US|CA)$/.test(navigator.language) ? 'mdy' : 'dmy';
  job.askMinutes = h.length > 0 && !/hour|hrs|min/i.test(head) && (/forever/i.test(head) || h[h.length >> 1] > 150); job.minutes = job.askMinutes || /min(ute)?s?\b|_min/i.test(head); batch = null;
}
const wordsLeft = () => tallyOf(valuesOf('status')).filter(w => !(job.places[w.text.toLowerCase()] ?? placeOf(w.text)));
const needsConsole = () => at('platform') < 0 || valuesOf('platform').some((v, i) => !v && table.columns[at('title')].values[i]);
const step = { columns: 1, words: 2, sort: 3, one: 3, check: 4 };

/* ---------- Screens ---------- */
const page = (title, html, next, { back = true, off = false } = {}) => {
  app.show(`${app.bar('Import a list')}<div class="body imp"><div class="dots" role="img" aria-label="Step ${step[job.step]} of 4">${[1, 2, 3, 4].map(n => `<i class="${n <= step[job.step] ? 'on' : ''}"></i>`).join('')}</div><h2>${title}</h2>${html}</div><div class="savebar imp-foot">${back ? '<button data-imp="back">Back</button>' : ''}${next ? `<button class="primary" data-imp="next" ${off ? 'disabled' : ''}>${next}</button>` : ''}</div>`); remember();
};
function drawStart(error = '') {
  const old = recall();
  app.show(`${app.bar('Import a list')}<div class="body imp"><h2>Bring your games in</h2><p>Use a CSV from a spreadsheet or another app. Its columns can be called anything. You’ll match them up next, and nothing is added until you’ve checked it.</p>${error ? `<p class="err" role="alert">${app.esc(error)}</p>` : ''}
  ${old?.text ? `<section class="panel imp-old"><b>Carry on where you left off</b><p class="soft small">${app.esc(old.name)}</p><div class="picks"><button class="primary" data-imp="resume">Carry on</button><button data-imp="forget">Start fresh</button></div></section>` : ''}
  <label class="button primary imp-file">Choose a CSV file<input type="file" id="imp-file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain,text/comma-separated-values,application/csv,application/vnd.ms-excel"></label>
  <label class="field">Or paste a list, one game on each line<textarea id="imp-paste" placeholder="Hades&#10;Celeste&#10;Outer Wilds" rows="5"></textarea></label><button data-imp="paste">Use this list</button>
  <details><summary>How do I get a CSV?</summary><ul><li>Google Sheets: File, Download, Comma-separated values.</li><li>Excel: Save as, then CSV UTF-8.</li><li>Numbers: Export to, CSV.</li></ul></details></div>`);
}
function drawColumns() {
  const known = job.fields.filter(Boolean).length, all = table.columns.length, name = at('title') >= 0;
  const list = table.columns.map((c, i) => {
    const seen = [...new Set(c.values.filter(Boolean))].slice(0, 4), f = job.fields[i], unsure = f ? !job.sure[i] : false;
    return `<li class="imp-col ${f ? '' : 'off'}"><div><b>${app.esc(c.name)}</b>${unsure ? '<span class="imp-tag">Check this</span>' : ''}</div><p class="soft small">${seen.length ? app.esc(seen.map(s => (s.length > 34 ? `${s.slice(0, 32)}…` : s)).join(' · ')) : 'Empty'}</p><select data-col="${i}" aria-label="What ${app.esc(c.name)} is">${option('', 'Leave this out', f)}${Object.entries(FIELDS).filter(([k]) => k !== 'precision' || f === k).map(([k, [l]]) => option(k, l, f)).join('')}</select></li>`;
  }).join('');
  page('What’s in each column?', `<p>${app.plural(table.rows, 'row')} in ${app.esc(job.name)}. ${known === all ? 'Every column was recognised.' : `${known} of ${all} columns were recognised.`} Change any that are wrong.</p>${name ? '' : '<p class="err" role="alert">Choose which column has the game names.</p>'}<ul class="imp-cols">${list}</ul>`, 'Next', { off: !name });
}
function drawWords() {
  const words = tallyOf(valuesOf('status')), systems = tallyOf(valuesOf('platform')), odd = systems.filter(s => !consoleOf(s.text)), easy = systems.filter(s => consoleOf(s.text)), out = [];
  if (words.length) out.push(`<section><h3>Your statuses</h3><p class="soft small">Where each one goes in Game Log.</p><ul class="imp-map">${words.slice(0, 60).map(({ text, n }) => { const k = text.toLowerCase(), now = job.places[k] ?? placeOf(text) ?? 'ask'; return `<li><span><b>${app.esc(text)}</b><span class="soft small">${app.plural(n, 'game')}</span></span><select data-word="${app.esc(k)}" aria-label="Where ${app.esc(text)} goes">${Object.entries(PLACES).map(([v, l]) => option(v, l, now)).join('')}${option('ask', 'Ask me next', now)}${option('skip', 'Don’t add these', now)}</select></li>`; }).join('')}</ul></section>`);
  const row = ({ text, n }) => { const k = text.toLowerCase(), auto = consoleOf(text), now = job.consoles[k] ?? auto ?? text; return `<li><span><b>${app.esc(text)}</b><span class="soft small">${app.plural(n, 'game')}</span></span><select data-system="${app.esc(k)}" aria-label="Console for ${app.esc(text)}">${CONSOLES.map(c => option(c, c, now)).join('')}${auto === text ? '' : option(text, `Keep “${text.slice(0, 30)}”`, now)}${option('', 'Leave blank', now)}</select></li>`; };
  if (odd.length) out.push(`<section><h3>Consoles</h3><p class="soft small">These aren’t ones Game Log knows. Keep the name, or file them under another.</p><ul class="imp-map">${odd.slice(0, 60).map(row).join('')}</ul></section>`);
  if (easy.some(s => s.text !== consoleOf(s.text))) out.push(`<details><summary>${app.plural(easy.length, 'console')} recognised</summary><ul class="imp-map">${easy.slice(0, 60).map(row).join('')}</ul></details>`);
  if (needsConsole()) out.push(`<section><h3>${at('platform') < 0 ? 'What did you play these on?' : 'What about games with no console?'}</h3><p class="soft small">You can change single games later.</p>${chips('console', [['', 'Leave blank'], ...CONSOLES.map(c => [c, c])], job.console)}</section>`);
  if (job.askScale) { const eg = valuesOf('rating').filter(v => readRating(v, job.of) != null).sort((a, b) => readRating(b, job.of) - readRating(a, job.of))[0]; out.push(`<section><h3>What are your ratings out of?</h3>${chips('of', [5, 10, 20, 100].map(n => [String(n), String(n)]), String(job.of))}${eg ? `<p class="soft small">${app.esc(eg)} becomes ${readRating(eg, job.of) ?? 'blank'} out of 10.</p>` : ''}</section>`); }
  if (job.askOrder) { const eg = [...valuesOf('started'), ...valuesOf('finished')].find(v => { const a = readDate(v, 'dmy'), b = readDate(v, 'mdy'); return a && b && a.date !== b.date; }); out.push(`<section><h3>How are your dates written?</h3><p class="soft small">Your list has ${app.esc(eg)}. Which day is that?</p>${chips('order', ['mdy', 'dmy'].map(o => [o, app.nice(readDate(eg, o).date)]), job.order)}</section>`); }
  if (job.askMinutes) { const eg = valuesOf('hours').find(v => readHours(v) > 60) ?? valuesOf('hours').find(Boolean); out.push(`<section><h3>Is time played in hours or minutes?</h3>${chips('minutes', [['1', 'Minutes'], ['', 'Hours']], job.minutes ? '1' : '')}<p class="soft small">${app.esc(eg)} becomes ${readHours(eg, job.minutes)} hours.</p></section>`); }
  if (at('price') >= 0) out.push('<p class="soft small">Prices come in as Canadian dollars, with no conversion.</p>');
  if (!out.some(s => !s.startsWith('<p'))) return false; page('Do these look right?', out.join(''), 'Next'); return true;
}
const LEFT = () => games().games.filter(g => !g.place);
function drawSort() {
  const list = LEFT(); if (!list.length) return false; const n = { finished: 0, played: 0, backlog: 0 }; for (const g of list) n[hint(g)]++; const clues = n.finished + n.played, all = games().games.length;
  page(list.length === all ? 'Where should these go?' : `${app.plural(list.length, 'game')} still need${list.length === 1 ? 's' : ''} a place`, `<p>${list.length === all ? `Your list doesn’t say whether you’ve finished these ${app.plural(all, 'game')}.` : 'The rest already have one from your list.'} How do you want to sort them?</p>
  ${clues ? `<section class="panel imp-way"><h3>Work it out from my list</h3><p class="soft small">${[n.finished && `${n.finished} finished, from a finish date`, n.played && `${n.played} played, from a start date, hours or rating`, n.backlog && `${n.backlog} to your backlog, with none of those`].filter(Boolean).join('. ')}.</p><button class="primary" data-imp="clues">Do that</button></section>` : ''}
  <section class="panel imp-way"><h3>Go through them one at a time</h3><p class="soft small">See each game and tap where it goes. You can stop and carry on later${list.length > 40 ? ', or send the rest somewhere at any point' : ''}.</p><button data-imp="one">Start with ${app.esc(list[0].title)}</button></section>
  <section class="panel imp-way"><h3>Put them all in one place</h3>${chips('all', ['finished', 'played', 'bounced', 'playing', 'ongoing', 'backlog'].map(k => [k, PLACES[k]]), null)}</section>`); return true;
}
const facts = g => [g.platform, g.started ? `Started ${app.nice(g.started, g.precision)}` : g.start_year && `Started ${g.start_year}`, g.finished && `Finished ${app.nice(g.finished, g.precision)}`, g.rating != null && `${g.rating}/10`, g.hours && `${g.hours} h`].filter(Boolean).join(' · ');
const MEANS = { finished: 'Reached the end', full: 'Did everything', played: 'Played it, not sure how far', bounced: 'Stopped, not going back', playing: 'On it now', ongoing: 'No real ending', backlog: 'Not started yet', skip: 'Leave it out' };
function drawOne() {
  const all = games().games, list = all.filter(g => !g.place), done = job.trail.length, g = list[0]; if (!g) return go('check');
  page(app.esc(g.title), `<p class="soft imp-facts">${app.esc(facts(g) || 'No other details in your list')}</p><div class="imp-places">${Object.entries(MEANS).map(([k, l]) => `<button data-imp="put" data-v="${k}" data-row="${g.row}"><b>${k === 'skip' ? 'Don’t add' : PLACES[k]}</b><span>${l}</span></button>`).join('')}</div>
  <p class="soft small" role="status">${done + 1} of ${done + list.length}</p><progress max="${done + list.length}" value="${done}"></progress>${list.length > 1 ? `<label class="field">Send the other ${list.length} somewhere<select id="imp-rest"><option value="">Keep going one at a time</option>${['finished', 'played', 'bounced', 'playing', 'ongoing', 'backlog', 'skip'].map(k => option(k, k === 'skip' ? 'Don’t add them' : PLACES[k], '')).join('')}</select></label>` : ''}`, '');
}
let known = null; const inLog = title => { if (!known) { known = new Map(); for (const e of app.state.entries) { const k = app.nameKey(e.title); known.set(k, [...(known.get(k) ?? []), e]); } } return known.get(app.nameKey(title)) ?? []; };
const NAMED = { rating: 'ratings', metacritic: 'Metacritic scores', hours: 'hours', hltb: 'times to beat', price: 'prices', started: 'start dates', finished: 'finish dates' };
function drawCheck() {
  const { games: all, problems, blank, twice } = games(), list = all.filter(g => g.place && g.place !== 'skip'), old = list.filter(g => inLog(g.title).length), fresh = list.length - old.length, adding = job.repeats === 'add' ? list.length : fresh, by = {}; for (const g of list) (by[g.place] ??= []).push(g);
  const bare = (by.backlog ?? []).filter(g => g.rating != null || g.started || g.finished || g.start_year).length;
  const wrong = Object.entries(problems), left = all.length - list.length, updates = job.repeats === 'fill' ? old.filter(g => filling(g)).length : 0;
  page(`${app.plural(list.length, 'game')} ready`, `<div class="imp-by">${Object.keys(PLACES).filter(k => by[k]).map(k => `<details data-place="${k}"><summary><b>${by[k].length}</b> ${PLACES[k]}</summary><div></div></details>`).join('')}</div>
  ${old.length ? `<section class="panel"><h3>${old.length === 1 ? '1 is' : `${old.length} are`} already in your log</h3><p class="soft small">${app.esc(old.slice(0, 3).map(g => g.title).join(', '))}${old.length > 3 ? ` and ${old.length - 3} more` : ''}.</p>${chips('repeats', [['skip', 'Skip them'], ['fill', 'Fill in what’s missing'], ['add', 'Add as another playthrough']], job.repeats)}${job.repeats === 'fill' ? '<p class="soft small">Blanks are filled from your list. What you’ve already logged stays. Backlog games your list says you’ve played move to your library.</p>' : ''}</section>` : ''}
  ${(by.backlog?.length ?? 0) && at('owned') < 0 ? `<label class="switch"><span>I own the games going to my backlog</span><input type="checkbox" id="imp-own" ${job.own ? 'checked' : ''}></label>` : ''}
  ${wrong.length || blank || twice || left ? `<details class="imp-notes"><summary>${wrong.length ? 'Some values couldn’t be read' : 'What’s being left out'}</summary><ul>${wrong.map(([f, l]) => `<li>${app.plural(l.length, 'value')} in ${NAMED[f]} left blank: ${app.esc(l.slice(0, 4).map(p => `“${p.value.slice(0, 24)}” for ${p.title}`).join(', '))}${l.length > 4 ? '…' : ''}</li>`).join('')}${blank ? `<li>${app.plural(blank, 'row')} with no game name</li>` : ''}${twice ? `<li>${app.plural(twice, 'row')} listed twice, word for word</li>` : ''}${left ? `<li>${app.plural(left, 'game')} you chose not to add</li>` : ''}</ul></details>` : ''}
  ${bare ? `<p class="soft small">Backlog games don’t keep a rating or dates, so ${bare === 1 ? 'one loses its' : `${bare} lose theirs`}. If you’ve played ${bare === 1 ? 'it' : 'them'}, open Backlog above and move ${bare === 1 ? 'it' : 'them'}.</p>` : ''}
  <p class="soft small">Covers, genres and any missing scores fill in by themselves after this.</p>`, adding ? `Add ${app.plural(adding, 'game')}${updates ? `, update ${updates}` : ''}` : updates ? `Update ${app.plural(updates, 'game')}` : 'Nothing new to add', { off: !adding && !updates });
}
const drawPlace = box => { const k = box.dataset.place, list = games().games.filter(g => g.place === k); box.lastElementChild.innerHTML = `<ul class="imp-map">${list.slice(0, 250).map(g => `<li><span><b>${app.esc(g.title)}</b><span class="soft small">${app.esc(facts(g))}</span></span><select data-row="${g.row}" aria-label="Where ${app.esc(g.title)} goes">${Object.entries(PLACES).map(([v, l]) => option(v, l, k)).join('')}${option('skip', 'Don’t add', k)}</select></li>`).join('')}</ul>${list.length > 250 ? `<p class="soft small">And ${list.length - 250} more.</p>` : ''}`; };

/* ---------- Moving between steps ---------- */
const DRAW = { columns: drawColumns, words: drawWords, sort: drawSort, one: drawOne, check: drawCheck }, ORDER = ['columns', 'words', 'sort', 'check'];
function go(to, by = 1) { job.step = to; if (DRAW[to]() === false) go(ORDER[ORDER.indexOf(to) + by], by); } // a step with nothing to ask is passed over
function back() {
  if (job.step === 'one') { const last = job.trail.pop(); if (last == null) return go('sort', -1); delete job.over[last]; return drawOne(); }
  if (job.step === 'columns') { job = null; remember(); return drawStart(); }
  if (job.step === 'check' && Object.keys(job.over).length) { const said = new Set(job.sorted ?? []); for (const r of said) delete job.over[r]; job.sorted = []; job.trail = []; }
  go(ORDER[ORDER.indexOf(job.step) - 1], -1);
}
const putAll = f => { for (const g of LEFT()) { job.over[g.row] = f(g); (job.sorted ??= []).push(g.row); } go('check'); };

/* ---------- Saving ---------- */
/** What a game in the log could take from its row in the list. */
function filling(g) {
  const e = inLog(g.title)[0], n = toEntry(g), add = {}, played = n.status !== 'backlog'; for (const k of ['rating', 'metacritic', 'hours', 'hltb', 'price', 'platform', 'notes', 'art_url']) if (e[k] == null && n[k] != null) add[k] = n[k]; if (!e.genres.length && n.genres) add.genres = n.genres;
  if (e.status === 'backlog' && played) { add.status = n.status; if (n.paused) add.paused = 1; } const lib = e.status !== 'backlog' || add.status; if (!lib) delete add.rating; if (lib && n.completed && !e.completed) add.completed = 1;
  if (lib && !e.started && !e.start_year && !e.finished) for (const k of ['started', 'start_year', 'finished', 'precision']) { if (n[k] != null) add[k] = n[k]; } else if (lib && !e.finished && n.finished && e.precision === 'day' && !n.precision && (e.started ?? '') <= n.finished) add.finished = n.finished; return Object.keys(add).length ? { id: e.id, add } : null;
}
let batch = null; // what's being saved. Kept if the connection drops, so carrying on sends exactly the same thing
async function save() {
  if (!batch) {
    const list = games().games.filter(g => g.place && g.place !== 'skip'), fresh = job.repeats === 'add' ? list : list.filter(g => !inLog(g.title).length), more = job.repeats === 'fill' ? list.filter(g => inLog(g.title).length).map(filling).filter(Boolean) : [];
    batch = { more, rows: fresh.map(g => { const e = toEntry(g); if (e.status === 'backlog' && at('owned') < 0 && g.place === 'backlog' && !job.own) e.owned = 0; if (job.repeats === 'add' && e.status !== 'backlog' && inLog(g.title).some(x => x.status !== 'backlog')) e.replay = 1; return e; }) };
  }
  const { rows, more } = batch, total = rows.length + more.length, foot = $('.imp-foot'); let done = 0; const says = () => { foot.innerHTML = `<progress max="${total}" value="${done}"></progress><p role="status">${done} of ${total} saved. Keep this open.</p>`; }; says();
  try {
    for (let i = 0, part = 0; i < rows.length; i += 100, part++) { const r = await app.call('import', 'POST', { stamp: job.stamp, part, entries: rows.slice(i, i + 100) }); r.entries.forEach(app.put); done += r.entries.length; says(); }
    for (let i = 0; i < more.length; i += 4) { (await Promise.all(more.slice(i, i + 4).map(({ id, add }) => app.call(`entries/${id}`, 'PATCH', add)))).forEach(app.put); done += Math.min(4, more.length - i); says(); }
  } catch (e) { if (!app.state.entries) return; foot.innerHTML = `<p class="err" role="alert">${app.esc(done ? e.message.replace('Nothing was saved.', '') : e.message)}${done ? ` ${done} of ${total} are saved.` : ''}</p>${done ? '' : '<button data-imp="back">Back</button>'}<button class="primary" data-imp="next">${done ? 'Carry on' : 'Try again'}</button>`; if (!done) batch = null; return; }
  batch = null;
  const stamp = job.stamp; job = null; known = null; remember(); app.done(); const by = {}; for (const e of rows) by[e.status] = (by[e.status] ?? 0) + 1;
  app.show(`${app.bar('Import a list')}<div class="body imp"><h2>${rows.length ? `${app.plural(rows.length, 'game')} added` : `${app.plural(more.length, 'game')} updated`}</h2><p>${Object.entries(by).map(([k, n]) => `${n} ${{ finished: 'finished', backlog: 'in your backlog' }[k] ?? k}`).join(', ')}${rows.length ? '.' : ''}${rows.length && more.length ? ` ${app.plural(more.length, 'game')} you already had got filled in.` : ''}</p>${rows.length ? `<p class="soft">Covers, genres and scores are being looked up now. It takes ${rows.length > 8 ? `about ${rows.length > 300 ? `${Math.round(rows.length / 300)} ${Math.round(rows.length / 300) === 1 ? 'hour' : 'hours'}` : `${Math.ceil(rows.length / 5)} minutes`}` : 'a minute or two'}, even with the app closed.</p>` : ''}<div class="picks"><button class="primary" data-imp="see">${by.backlog === rows.length && rows.length ? 'See my backlog' : 'See my library'}</button>${rows.length ? `<button data-imp="undo" data-v="${stamp}">Undo</button>` : ''}</div></div>`);
}
/** Take back everything one import added. Asks twice. */
export async function undo(a, button, stamp) {
  app = a; if (!button.dataset.sure) { button.dataset.sure = 1; button.textContent = 'Tap again to remove them'; return; } button.disabled = true;
  try { const { removed } = await app.call(`import/${stamp}`, 'DELETE'); app.state.entries = app.state.entries.filter(e => !(e.source ?? '').startsWith(`import:${stamp}:`)); known = null; if (app.sheet.open) app.sheet.close(); app.done(); app.toast(`${app.plural(removed, 'game')} removed`); } catch (e) { app.toast(e.message); button.disabled = false; }
}

/* ---------- Taps ---------- */
async function tap(ev) {
  const t = ev.target.closest('[data-imp]'); if (!t) return; const act = t.dataset.imp, v = t.dataset.v;
  if (act === 'next') { if (job.step === 'check') save(); else go(ORDER[ORDER.indexOf(job.step) + 1]); } else if (act === 'back') back();
  else if (act === 'paste') read(() => $('#imp-paste').value, 'your list'); else if (act === 'forget') { job = null; remember(); drawStart(); }
  else if (act === 'resume') { try { job = recall(); job.past = [...(job.past ?? []), job.stamp]; job.stamp = Date.now().toString(36); batch = null; table = parse(job.text); DRAW[job.step](); } catch { job = null; remember(); drawStart('That list couldn’t be opened again. Choose the file once more.'); } }
  else if (['console', 'of', 'order', 'minutes'].includes(act)) { job[act] = act === 'of' ? +v : act === 'minutes' ? !!v : v; again(drawWords); }
  else if (act === 'clues') putAll(hint); else if (act === 'all') putAll(() => v); else if (act === 'one') { job.trail = []; go('one'); }
  else if (act === 'put') { job.over[t.dataset.row] = v; job.trail.push(+t.dataset.row); (job.sorted ??= []).push(+t.dataset.row); drawOne(); }
  else if (act === 'repeats') { job.repeats = v; again(drawCheck); } else if (act === 'see') { app.sheet.close(); app.open(/backlog/.test(t.textContent) ? 'backlog' : 'library'); } else if (act === 'undo') undo(app, t, v);
}
const again = draw => { const y = app.sheet.scrollTop; draw(); app.sheet.scrollTop = y; }; // redraw without jumping to the top
async function read(get, name) { batch = null; try { load(await get(), name); drawColumns(); } catch (e) { drawStart(e.message); } }
function change(ev) {
  const t = ev.target, d = t.dataset;
  if (t.id === 'imp-file' && t.files[0]) { const f = t.files[0]; if (f.size > 1e7) return drawStart('That file is over 10 MB. Export just the list of games.'); read(async () => decode(await f.arrayBuffer()), f.name); }
  else if (d.col) { const i = +d.col, had = t.value && t.value !== 'notes' ? job.fields.indexOf(t.value) : -1; if (had >= 0) { job.fields[had] = ''; app.toast(`“${table.columns[had].name}” is left out now`); } job.fields[i] = t.value; job.sure[i] = true; job.over = {}; settle(); again(drawColumns); if (matchMedia('(pointer:fine)').matches) $(`[data-col="${i}"]`)?.focus(); // on a phone, focus would open the menu again
  }
  else if ('word' in d) { job.places[d.word] = t.value; remember(); } else if ('system' in d) { job.consoles[d.system] = t.value; remember(); }
  else if (d.row) { job.over[d.row] = t.value; const open = [...app.sheet.querySelectorAll('.imp-by details[open]')].map(x => x.dataset.place); again(drawCheck); for (const x of app.sheet.querySelectorAll('.imp-by details')) if (open.includes(x.dataset.place)) x.open = true; }
  else if (t.id === 'imp-rest' && t.value) putAll(() => t.value); else if (t.id === 'imp-own') { job.own = t.checked; remember(); }
}
let ready = false;
export function open(a) {
  app = a; known = null; if (!ready) { ready = true; app.sheet.addEventListener('click', tap); app.sheet.addEventListener('change', change); app.sheet.addEventListener('toggle', ev => { if (ev.target.dataset?.place && ev.target.open) drawPlace(ev.target); }, true); }
  drawStart();
}
