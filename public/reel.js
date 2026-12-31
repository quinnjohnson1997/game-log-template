{ // A short promo that plays the real app, with your own games in it. Nothing is saved while it runs.
const $ = s => document.querySelector(s), pause = ms => new Promise(r => setTimeout(r, ms)), app = $('#app'), cave = $('#cave'), body = document.body;
const inside = s => app.contentDocument.querySelector(s), press = s => inside(s)?.click();
const fit = () => { const w = $('#phone').offsetWidth; $('#phone').style.setProperty('--k', w / 390); }; addEventListener('resize', fit); fit();
const level = () => { scrollTo(0, 0); for (const e of [document.documentElement, body, $('#stand'), $('#phone')]) e.scrollTop = e.scrollLeft = 0; }; // nothing here should ever scroll
addEventListener('scroll', level, true); window.visualViewport?.addEventListener('scroll', level);
const until = async (test, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await pause(100)) { try { if (test()) return true; } catch {} } return false; };
const glide = (ms, step) => new Promise(done => { const t0 = performance.now(), f = now => { const t = Math.min(1, (now - t0) / ms); step(t * t * (3 - 2 * t)); if (t < 1) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
let games = [], star, soon = [], recent = [], backup = false;
function say(text) { const l = $('#line'); l.classList.remove('out'); l.replaceChildren(...text.split(' ').flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w; s.style.setProperty('--i', i); return [s, ' ']; })); }
function call(id, text, x, y) { const c = $(id); c.textContent = text; Object.assign(c.style, { left: x < 50 ? `${x}%` : 'auto', right: x < 50 ? 'auto' : `${100 - x}%`, top: `${y}%` }); c.classList.add('on'); }
const hush = async () => { for (const c of document.querySelectorAll('.call')) c.classList.remove('on'); $('#line').classList.add('out'); await pause(180); };
const pose = (ry, rx, s = 1) => { const p = $('#phone').style; p.setProperty('--ry', `${ry}deg`); p.setProperty('--rx', `${rx}deg`); p.setProperty('--s', s); };
const strip = c => $('#phone').style.setProperty('--strip', c);
async function scene(name, line, color) { await hush(); level(); body.dataset.scene = name; strip(color); if (line) say(line); }

function dress() { // dark, and nothing about what you've spent: the reel is for showing other people
  const d = app.contentDocument; d.documentElement.dataset.theme = 'dark';
  if (!d.querySelector('#for-reel')) { const s = d.createElement('style'); s.id = 'for-reel'; s.textContent = '#sheet[open]:not(.dock),#story[open]{position:fixed;inset:0;z-index:50}:focus-visible{outline:none!important}.wide th:last-child,.wide td:last-child,#toast,#filling,.recap,.news::after{display:none!important}::-webkit-scrollbar{display:none}html{scrollbar-width:none}'; d.head.append(s); }
  for (const n of d.querySelectorAll('.nums div')) if (n.textContent.includes('$')) { if (n.querySelector('dt').textContent === 'Spent') n.style.visibility = 'hidden'; else n.querySelector('.note')?.remove(); }
}
const tidy = () => { dress(); const w = app.contentWindow; w.HTMLDialogElement.prototype.show = w.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; w.HTMLElement.prototype.focus = () => {}; // opens the form without taking focus, which made iPhones scroll the reel
  new (app.contentWindow.MutationObserver)(dress).observe(inside('#view'), { childList: true }); }; // before each new screen is seen
function hang() { // the wall of covers
  const list = [...games].filter(e => /^https:/.test(e.art_url ?? '')).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 40), cols = [[], [], [], []]; list.forEach((e, i) => cols[i % 4].push(e));
  $('#wall').replaceChildren(...cols.map(c => { const d = document.createElement('div'); for (const e of [...c, ...c.slice(0, 4)]) { const i = new Image(); i.alt = ''; i.onerror = () => i.remove(); i.src = e.art_url; d.append(i); } return d; }));
}
async function ready() {
  const got = await gameLogCopy.load().catch(e => { if (e.status === 401) { location.href = '/'; return null; } if (e.kept) return e.kept; throw e; }); if (!got) return;
  games = got.entries; backup = !!got.backup?.on; star = games.filter(e => e.art_url && e.status !== 'backlog').sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.hours ?? 0) - (a.hours ?? 0))[0]; hang();
  const list = q => fetch(`/api/radar${q}`).then(x => x.json()).then(x => x.games ?? []).catch(() => []); // asked now, so those screens are quick later
  const warm = Promise.all([list(''), list('?recent=1')]).then(l => { [soon, recent] = l; for (const g of [...[...soon].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12), ...[...recent].sort((a, b) => (b.critics ?? 0) - (a.critics ?? 0)).slice(0, 8)]) if (g.cover ?? g.wide) new Image().src = g.cover ?? g.wide; });
  app.src = '/#home'; await until(() => inside('#view .hero')); tidy();
  await Promise.race([Promise.all([...document.querySelectorAll('#wall img')].map(i => i.complete || new Promise(d => { i.addEventListener('load', d); i.addEventListener('error', d); }))), pause(9000)]);
  await Promise.race([warm, pause(6000)]); $('#play').disabled = false; $('#play').textContent = 'Play';
}
const pressed = async (sel, wait = 260) => { // a fingertip, then the tap
  const e = inside(sel); if (!e) return false; const r = e.getBoundingClientRect(), d = app.contentDocument, dot = d.createElement('i');
  Object.assign(dot.style, { position: 'fixed', left: `${r.left + r.width / 2 - 24}px`, top: `${r.top + r.height / 2 - 24}px`, width: '48px', height: '48px', borderRadius: '50%', background: '#ffffff80', boxShadow: '0 0 0 2px #fff, 0 2px 12px #0008', zIndex: 2147483647, pointerEvents: 'none' }); d.body.append(dot);
  dot.animate([{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.55 }, { transform: 'scale(.8)', opacity: 1 }], { duration: wait, fill: 'forwards' }); await pause(wait); e.click(); dot.animate({ opacity: 0, transform: 'scale(1.3)' }, { duration: 220, fill: 'forwards' }); setTimeout(() => dot.remove(), 240); return true;
};
const tab = name => press(`#tabs [data-tab=${name}]`), INK = '#16181d', shut = () => press('#sheet [data-close]');

// Each scene plays only when this log has something to show in it.
const scenes = {
  async shelf() {
    pose(-9, 4); await scene('shelf', 'Your year, on a shelf', '#1f56d8'); await pause(600); pose(0, 0);
    const scrub = inside('#scrub'), slide = v => { scrub.value = v; scrub.dispatchEvent(new (app.contentWindow.Event)('input', { bubbles: true })); };
    if (scrub) { const top = +scrub.max; glide(2700, t => slide(top - t * Math.min(top, 14))).then(() => scrub.dispatchEvent(new (app.contentWindow.Event)('change', { bubbles: true }))); } await pause(450); call('#one', 'Swipe through every game', -9, 33); await pause(2400);
  },
  async add() {
    await scene('add', 'Type a name. The rest fills in.', INK); pose(8, 2); press('#add'); await pause(950); pose(0, 0, 1.03);
    const f = inside('#i-title'); if (f) { const have = new Set(games.map(e => e.title.toLowerCase())), name = ['Outer Wilds', 'Celeste', 'Disco Elysium', 'Portal 2', 'Cuphead', 'Stray', 'Firewatch'].find(n => !have.has(n.toLowerCase())) ?? 'Tetris Effect'; for (let i = 1; i <= name.length; i++) { f.value = name.slice(0, i); await pause(48); } f.dispatchEvent(new (app.contentWindow.Event)('input', { bubbles: true })); }
    if (await until(() => inside('#found .hit'), 4000)) await pause(250); call('#one', 'Art, genre, score and price, found for you', 108, 47); await pause(2100);
  },
  async finish() {
    const now = games.find(e => e.status === 'playing' && e.art_url) ?? games.find(e => e.status === 'playing'); if (!now) return;
    tab('home'); await scene('finish', 'Finished? Give it a score', INK); await until(() => inside('#view .hero')); const open = inside(`[data-open="${now.id}"]`); if (!open) return; open.click(); press('#sheet [data-quick=finished]');
    if (!await until(() => inside('#wrap'), 1500)) return; pose(-7, 3); await pause(500); pose(0, 0, 1.03); await pressed('#wrap [name=whole][value="9"]'); call('#one', 'Out of ten, halves too', -9, 40); await pause(450); await pressed('#wrap [name=completed]'); await pause(1300); shut();
  },
  async library() {
    tab('library'); await scene('library', 'Your whole library', INK); pose(-7, 3); await pause(450); const w = app.contentWindow; pose(0, 0); glide(2500, t => w.scrollTo(0, t * 1500)); await pause(600); call('#two', `${games.filter(e => e.status !== 'backlog').length} games, by console, genre and year`, 108, 40); await pause(2000);
  },
  async backlog() {
    if (games.filter(e => e.status === 'backlog').length < 4) return;
    tab('backlog'); await scene('backlog', 'Know what’s waiting', INK); app.contentWindow.scrollTo(0, 0); pose(7, 3); await pause(500); pose(0, 0); await pause(250); await pressed('[data-sort=beat]'); call('#one', 'Sort by time to beat or cost per hour', -9, 26); await pause(2100);
  },
  async quiz() {
    if (!inside('#view [data-act=quiz]')) return;
    await scene('quiz', 'Can’t decide? Ask it', INK); await pressed('#view [data-act=quiz]'); await pause(500);
    for (const want of [['any'], ['RPG', 'Adventure', 'Action'], ['no'], ['taste']]) { const pick = want.find(v => inside(`#sheet [data-answer="${v}"]`)); if (!pick) continue; await pressed(`#sheet [data-answer="${pick}"]`, 340); await pause(280); }
    if (await until(() => inside('#sheet .why'), 1500)) { pose(-5, 2, 1.03); call('#two', 'One pick, and why it suits you', 108, 30); await pause(2300); } pose(0, 0); shut();
  },
  async radar() {
    if (!soon.length && !recent.length) return; tab('backlog'); app.contentWindow.scrollTo(0, 0);
    if (soon.length) { await scene('radar', 'See what’s coming', INK); await pressed('[data-soon=soon]'); await until(() => inside('.soon'), 5000); pose(7, 3); await pause(500); pose(0, 0); glide(1900, t => app.contentWindow.scrollTo(0, t * 420)); call('#one', 'Add it to your backlog in a tap', -9, 46); await pause(2000); }
    if (recent.length) { await scene('radar', 'And what just came out', INK); app.contentWindow.scrollTo(0, 0); await pressed('[data-soon=recent]'); await until(() => inside('.soon'), 5000); await pause(350); await pressed('[data-awaited=critics]'); call('#two', 'The last three months, best reviewed first', 108, 50); await pause(1900); }
  },
  async stats() {
    tab('stats'); await scene('stats', 'See how you play', INK); pose(7, 3); await pause(400); pose(0, 0); glide(2400, t => app.contentWindow.scrollTo(0, t * 620)); await pause(450); call('#one', 'Years, genres and ratings', -9, 44); await pause(1900);
  },
  async review() {
    const b = inside('[data-review]'); if (!b) return; const key = `gl-review-${b.dataset.review}`; let seen = null; try { seen = localStorage.getItem(key); } catch {}
    await scene('review', 'Your year in review', '#1f56d8'); b.click(); try { if (seen == null) localStorage.removeItem(key); } catch {} // watching the reel doesn't count as opening it
    const r = inside('#story .reel'); if (!r) return; await pause(1100); const tones = { blue: '#1f56d8', yellow: '#ffd21f', ink: INK }, most = Math.min(4, r.children.length - 1);
    for (let i = 1; i < most; i++) { r.scrollTo({ left: i * r.clientWidth, behavior: 'smooth' }); strip(tones[r.children[i].classList[1]] ?? INK); if (i === 1) call('#two', 'A story you can share', 108, 77); await pause(1150); }
    inside('#story').open = false;
  },
  async cave() {
    if (!await until(() => cave.contentDocument.querySelector('#wait.off'), 4000)) return;
    const c = cave.contentWindow.cave; c.warm(); await scene('cave', 'Then step inside it', '#0d101a'); pose(0, 0, 1.03); await pause(1300); c.wide(); await pause(1000); c.sort(); call('#one', 'Re-sort the shelves in 3D', -9, 22); await pause(2000); $('#one').classList.remove('on');
    if (star) { c.hold(star.id); await pause(1000); call('#two', 'Pick up any game', 108, 64); await pause(1500); $('#two').classList.remove('on'); }
    if (c.bests()) { await hush(); say('Finish it all, show it off'); c.see('best'); await pause(1500); call('#one', 'Every 100% game gets a place', -9, 24); await pause(2000); $('#one').classList.remove('on'); }
    await hush(); say('Make the room yours'); c.tour('consoles'); await pause(700); call('#one', 'Your real consoles, in 3D', -9, 70); await pause(1900); $('#one').classList.remove('on'); c.see('look'); await pause(700); call('#two', 'Four rooms, each with its own look', 108, 74); for (const t of c.themes()) { c.theme(t); await pause(1700); }
  },
  async more() {
    await hush(); $('#line').replaceChildren(); body.classList.remove('up'); body.dataset.scene = 'more';
    const list = ['Xbox, PlayStation, Nintendo and PC', 'Replays kept as their own runs', 'Pause a game and come back', backup ? 'Backed up every week' : null, 'Yours to download any time'].filter(Boolean);
    $('#more').replaceChildren(...list.map((t, i) => { const li = document.createElement('li'); li.textContent = t; li.style.setProperty('--i', i); return li; })); await pause(700 + list.length * 520);
  },
};
async function play() {
  $('#cover').classList.add('off'); $('#tag').textContent = 'Every game you’ve ever played.'; cave.src = '/cave'; await pause(700);
  await scene('open'); await pause(2500); body.classList.add('up');
  for (const [name, run] of Object.entries(scenes)) try { await run(); } catch (e) { console.error('reel', name, e); } // one that trips is skipped
  await hush(); $('#line').replaceChildren(); body.classList.remove('up'); $('#tag').textContent = 'Log it. Rate it. Shelve it.'; body.dataset.scene = 'end'; await pause(3400);
  cave.src = 'about:blank'; app.src = 'about:blank'; await pause(60); $('#play').textContent = 'Play again'; $('#cover').classList.remove('off'); app.src = '/#home'; await until(() => inside('#view .hero')); tidy(); body.dataset.scene = 'ready';
}
$('#play').addEventListener('click', play); ready();
}
