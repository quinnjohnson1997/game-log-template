{ // A short promo that plays the real app, with your own games in it. Nothing is saved while it runs.
const $ = s => document.querySelector(s), pause = ms => new Promise(r => setTimeout(r, ms)), app = $('#app'), cave = $('#cave'), body = document.body;
const inside = s => app.contentDocument.querySelector(s), press = s => inside(s)?.click();
const fit = () => { const w = $('#phone').offsetWidth; $('#phone').style.setProperty('--k', w / 390); }; addEventListener('resize', fit); fit();
const level = () => { scrollTo(0, 0); for (const e of [document.documentElement, body, $('#stand'), $('#phone')]) e.scrollTop = e.scrollLeft = 0; }; // nothing here should ever scroll
addEventListener('scroll', level, true); window.visualViewport?.addEventListener('scroll', level);
const until = async (test, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await pause(100)) { try { if (test()) return true; } catch {} } return false; };
const glide = (ms, step) => new Promise(done => { const t0 = performance.now(), f = now => { const t = Math.min(1, (now - t0) / ms); step(t * t * (3 - 2 * t)); if (t < 1) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
let games = [], star;
function say(text) { const l = $('#line'); l.classList.remove('out'); l.replaceChildren(...text.split(' ').flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w; s.style.setProperty('--i', i); return [s, ' ']; })); }
function call(id, text, x, y) { const c = $(id); c.textContent = text; Object.assign(c.style, { left: x < 50 ? `${x}%` : 'auto', right: x < 50 ? 'auto' : `${100 - x}%`, top: `${y}%` }); c.classList.add('on'); }
const hush = async () => { for (const c of document.querySelectorAll('.call')) c.classList.remove('on'); $('#line').classList.add('out'); await pause(180); };
const pose = (ry, rx, s = 1) => { const p = $('#phone').style; p.setProperty('--ry', `${ry}deg`); p.setProperty('--rx', `${rx}deg`); p.setProperty('--s', s); };
const strip = c => $('#phone').style.setProperty('--strip', c);
async function scene(name, line, color) { await hush(); level(); body.dataset.scene = name; strip(color); if (line) say(line); }

function dress() { // dark, and no prices: the reel is for showing other people
  const d = app.contentDocument; d.documentElement.dataset.theme = 'dark';
  if (!d.querySelector('#for-reel')) { const s = d.createElement('style'); s.id = 'for-reel'; s.textContent = ':focus-visible{outline:none!important}.wide th:last-child,.wide td:last-child,#toast,#filling,.recap,.news::after{display:none!important}::-webkit-scrollbar{display:none}html{scrollbar-width:none}'; d.head.append(s); }
  for (const n of d.querySelectorAll('.nums div')) if (n.textContent.includes('$')) { if (n.querySelector('dt').textContent === 'Spent') n.style.visibility = 'hidden'; else n.querySelector('.note')?.remove(); }
}
const tidy = () => { dress(); app.contentWindow.HTMLDialogElement.prototype.show = function () { this.open = true; }; // opens the form without taking focus, which made iPhones scroll the reel
  new (app.contentWindow.MutationObserver)(dress).observe(inside('#view'), { childList: true }); }; // before each new screen is seen
function hang() { // the wall of covers
  const list = [...games].filter(e => /^https:/.test(e.art_url ?? '')).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 40), cols = [[], [], [], []]; list.forEach((e, i) => cols[i % 4].push(e));
  $('#wall').replaceChildren(...cols.map(c => { const d = document.createElement('div'); for (const e of [...c, ...c.slice(0, 4)]) { const i = new Image(); i.alt = ''; i.onerror = () => i.remove(); i.src = e.art_url; d.append(i); } return d; }));
}
async function ready() {
  const r = await fetch('/api/entries'); if (r.status === 401) { location.href = '/'; return; }
  games = (await r.json()).entries; star = games.filter(e => e.art_url && e.status !== 'backlog').sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.hours ?? 0) - (a.hours ?? 0))[0]; hang();
  app.src = '/#home'; await until(() => inside('#view .hero')); tidy();
  await Promise.race([Promise.all([...document.querySelectorAll('#wall img')].map(i => i.complete || new Promise(d => { i.addEventListener('load', d); i.addEventListener('error', d); }))), pause(9000)]);
  $('#play').disabled = false; $('#play').textContent = 'Play';
}
async function play() {
  $('#cover').classList.add('off'); $('#tag').textContent = 'Every game you’ve ever played.'; cave.src = '/cave'; await pause(700);
  await scene('open'); await pause(2900);

  body.classList.add('up'); pose(-9, 4); await scene('shelf', 'Your year, on a shelf', '#1f56d8'); await pause(700); pose(0, 0);
  const scrub = inside('#scrub'), slide = v => { scrub.value = v; scrub.dispatchEvent(new (app.contentWindow.Event)('input', { bubbles: true })); };
  if (scrub) { const top = +scrub.max; glide(3000, t => slide(top - t * Math.min(top, 14))).then(() => scrub.dispatchEvent(new (app.contentWindow.Event)('change', { bubbles: true }))); } await pause(500); call('#one', 'Swipe through every game', -9, 33); await pause(2700);

  await scene('add', 'Type a name. The rest fills in.', '#16181d'); pose(8, 2); press('#add'); await pause(950); pose(0, 0, 1.03);
  const f = inside('#i-title'); if (f) { const have = new Set(games.map(e => e.title.toLowerCase())), name = ['Outer Wilds', 'Celeste', 'Disco Elysium', 'Portal 2', 'Cuphead', 'Stray', 'Firewatch'].find(n => !have.has(n.toLowerCase())) ?? 'Tetris Effect'; for (let i = 1; i <= name.length; i++) { f.value = name.slice(0, i); await pause(48); } f.dispatchEvent(new (app.contentWindow.Event)('input', { bubbles: true })); }
  if (await until(() => inside('#found .hit'), 4000)) await pause(250); call('#one', 'Art, genre and score, found for you', 108, 47); await pause(2000);

  press('#tabs [data-tab=library]'); await scene('library', 'Your whole library', '#16181d'); pose(-7, 3); await pause(500); const w = app.contentWindow; pose(0, 0); glide(2600, t => w.scrollTo(0, t * 1500)); await pause(700); call('#two', `${games.filter(e => e.status !== 'backlog').length} games and counting`, 108, 40); await pause(1900);

  press('#tabs [data-tab=stats]'); await scene('stats', 'See how you play', '#16181d'); pose(7, 3); await pause(450); pose(0, 0); glide(2700, t => w.scrollTo(0, t * 620)); await pause(500); call('#one', 'Years, genres and ratings', -9, 44); await pause(2100);

  if (await until(() => cave.contentDocument.querySelector('#wait.off'), 4000)) {
    const c = cave.contentWindow.cave; await scene('cave', 'Then step inside it', '#0d101a'); pose(0, 0, 1.03); await pause(1400); c.wide(); await pause(1100); c.sort(); call('#one', 'Re-sort the shelves in 3D', -9, 22); await pause(2300); $('#one').classList.remove('on'); if (star) c.hold(star.id); await pause(2700);
  }
  await hush(); $('#line').replaceChildren(); body.classList.remove('up'); $('#tag').textContent = 'Log it. Rate it. Shelve it.'; body.dataset.scene = 'end'; await pause(3600);
  cave.src = 'about:blank'; app.src = 'about:blank'; await pause(60); $('#play').textContent = 'Play again'; $('#cover').classList.remove('off'); app.src = '/#home'; await until(() => inside('#view .hero')); tidy(); body.dataset.scene = 'ready';
}
$('#play').addEventListener('click', play); ready();
}
