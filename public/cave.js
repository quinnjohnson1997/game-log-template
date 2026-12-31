// The game cave: a small 3D room with every logged game on its shelves. Drawn with three.js (vendor/three.js, MIT).
import * as T from './vendor/three.js';
import { D2, FRONT, HIGH, LOOKS, RENAMED, W2, WOODS, beanbag, box, fetchScans, glow, inkMetal, lay, mat, plane, scan, shared, shelfLight, spill, tube, under } from './rooms.js';

const $ = s => document.querySelector(s), esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);
const api = async (path, method = 'GET', body) => {
  const r = await fetch(`/api/${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  if (r.status === 401) { location.href = '/'; throw new Error('Sign in first.'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? 'That didn’t work.'); return d;
};
let hintTimer; const hint = text => { const h = $('#hint'); h.textContent = text; h.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('on'), 3600); };

/* ---------- The log ---------- */
const INKS = [['#1746a2', '#fff'], ['#f2c230', '#15171c'], ['#b6284a', '#fff'], ['#0e6e6e', '#fff'], ['#e96a2c', '#15171c'], ['#4b2e83', '#fff'], ['#bcd8ea', '#15171c'], ['#28303f', '#fff']]; // the same colours as the shelf on Home
const inks = e => { let h = 0; for (const c of e.title) h = (h * 31 + c.charCodeAt(0)) >>> 0; return INKS[h % INKS.length]; };
const BAND = { Xbox: '#107c10', PlayStation: '#0b3f97', 'Nintendo Switch': '#d8101f', PC: '#5b6270' }, band = e => BAND[e.platform] ?? '#3b4150';
const STATUS = { playing: 'Playing', ongoing: 'Ongoing', finished: 'Finished', bounced: 'Bounced', played: 'Played', backlog: 'Backlog' };
const when = e => e.started ?? (e.start_year ? `${e.start_year}-00-00` : e.finished) ?? '';
const nice = (iso, e) => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); if (e.precision === 'year' || !m) return String(y); return new Date(y, m - 1, d || 1).toLocaleDateString('en-CA', { month: 'short', year: 'numeric', ...(e.precision === 'month' ? {} : { day: 'numeric' }) }); };
const byTitle = (a, b) => key(a).localeCompare(key(b), 'en', { numeric: true }), key = e => e.title.replace(/^(the|a|an) /i, '');
const letter = e => { const c = key(e).normalize('NFKD')[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
const SORTS = {
  console: ['Console', e => (e.platform ?? 'No console'), list => ['Xbox', 'PlayStation', 'Nintendo Switch', 'PC', 'No console'].filter(k => list.includes(k))],
  completion: ['Completion', e => (e.status !== 'backlog' && e.completed ? '100%' : STATUS[e.status]), list => ['100%', 'Finished', 'Playing', 'Ongoing', 'Played', 'Bounced', 'Backlog'].filter(k => list.includes(k))],
  rating: ['Rating', e => (e.rating == null ? 'Not rated' : String(Math.floor(e.rating))), list => [...list].sort((a, b) => (a === 'Not rated') - (b === 'Not rated') || b - a)],
  title: ['A to Z', letter, list => [...list].sort((a, b) => (a === '#' ? -1 : b === '#' ? 1 : a.localeCompare(b)))],
  year: ['Year', e => when(e).slice(0, 4) || 'No date', list => [...list].sort((a, b) => (a === 'No date') - (b === 'No date') || b.localeCompare(a))],
};
let games = [], room = null;
const find = id => games.find(e => e.id === id);

/* ---------- Drawing on canvases ---------- */
const paint = (w, h, draw, repeat) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); } return t;
};
const font = (g, size, weight = 800) => { g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`; };
const cut = (g, text, w) => { if (g.measureText(text).width <= w) return text; while (text.length > 1 && g.measureText(`${text}…`).width > w) text = text.slice(0, -1); return `${text.trim()}…`; };
function lines(g, text, w, most) {
  const out = ['']; for (const word of text.split(' ')) { const next = `${out.at(-1)} ${word}`.trim(); if (out.at(-1) && g.measureText(next).width > w) out.push(word); else out[out.length - 1] = next; }
  return out.length > most ? [...out.slice(0, most - 1), cut(g, out.slice(most - 1).join(' '), w)] : out.map(l => cut(g, l, w));
}
const fill = (g, img, x, y, w, h) => { const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s; g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h); };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wood = (base, dark, planks) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.strokeStyle = dark; g.globalAlpha = 0.04 + rnd() * 0.1; g.lineWidth = 0.6 + rnd() * 2; const y = rnd() * h, b = rnd() * 8 - 4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + b, w * 0.7, y - b, w, y); g.stroke(); }
  if (planks) for (let i = 0; i < planks; i++) { const y = (i * h) / planks; g.globalAlpha = rnd() * 0.16; g.fillStyle = rnd() > 0.5 ? '#000' : '#fff'; g.fillRect(0, y, w, h / planks); g.globalAlpha = 0.5; g.fillStyle = '#000'; g.fillRect(0, y, w, 2); g.fillRect(((i * 0.37) % 1) * w, y, 2, h / planks); }
  g.globalAlpha = 1;
};
const art = new Map();
/** A game's art, by way of our own server so it may be drawn on. Null when it has none. */
const loadArt = id => { if (!art.has(id)) art.set(id, find(id)?.art_url ? loadImage(`/api/entries/${id}/art`) : Promise.resolve(null)); return art.get(id); };
const loadImage = src => new Promise(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });
const covers = new Map(), PLACE = { w: 532, h: 840, band: 42 };
/** The real upright cover, or null. */
const loadCover = id => { if (!covers.has(id)) covers.set(id, loadImage(`/api/entries/${id}/case`)); return covers.get(id); };
/** Art filling a shape of any proportions: a soft, stretched copy behind and the whole picture on top. */
function backdrop(g, img, e, w, h) {
  g.fillStyle = inks(e)[0]; g.fillRect(0, 0, w, h); if (!img) return;
  const s = document.createElement('canvas'); s.width = 12; s.height = 18; fill(s.getContext('2d'), img, 0, 0, 12, 18);
  g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, w, h); g.fillStyle = '#0b0e1566'; g.fillRect(0, 0, w, h);
}
function tall(g, img, e, w, h, top = 0) { // an upright cover
  backdrop(g, img, e, w, h); const ah = Math.round((w * 353) / 616), y = top + (h - top) * 0.13;
  if (img) fill(g, img, 0, y, w, ah);
  const on = img ? '#fff' : inks(e)[1]; g.fillStyle = on; g.textBaseline = 'top'; font(g, w * 0.095);
  let ty = img ? y + ah + h * 0.045 : top + h * 0.2; for (const l of lines(g, e.title, w * 0.86, 4)) { g.fillText(l, w * 0.07, ty); ty += w * 0.105; }
  return { on };
}

/* ---------- The stage ---------- */
const renderer = new T.WebGLRenderer({ canvas: $('#room'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new T.Scene(); scene.background = new T.Color('#0d101a');
const camera = new T.PerspectiveCamera(70, 1, 0.05, 30); camera.rotation.order = 'YXZ';
let awakeUntil = 0; const wake = (ms = 500) => { awakeUntil = Math.max(awakeUntil, performance.now() + ms); };
const shade = () => { renderer.shadowMap.needsUpdate = true; wake(); };
const clear = g => { for (const o of [...g.children]) { g.remove(o); o.traverse(m => { m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { if (!x.userData.shared) { x.map?.dispose(); x.dispose(); } } }); } };

/* ---------- The look: surfaces, lights, ceiling, views and props, all from rooms.js ---------- */
const lookNow = () => LOOKS[room.theme], shelfWood = shared(mat('#7d5138', 0.55)), shelfBack = shared(mat('#2c1d15', 0.9)), dark = shared(mat('#14161c', 0.45)), trim = shared(mat('#11131a', 0.7)), strips = shared(glow('#ffc98a', 2));
const shell = new T.Group(), extras = new T.Group(), sky = new T.HemisphereLight('#fff', '#444', 1), beam = new T.SpotLight('#fff', 20, 9, 1.05, 0.7, 1.7), points = {}; scene.add(shell, extras, sky);
{
  beam.position.set(0.2, 2.8, 0.5); beam.target.position.set(0, 0, -0.7); beam.castShadow = true; beam.shadow.mapSize.set(1536, 1536); beam.shadow.bias = -0.0008; beam.shadow.normalBias = 0.02; beam.shadow.radius = 5; beam.shadow.camera.near = 0.3; scene.add(beam, beam.target);
  // the same seven lamps in every look, so changing it is quick: only their place, colour and strength differ
  for (const [k, x, y, z, far] of [['neon', 0, 2.45, -2.6, 5], ['tv', 0, 1.5, -2.2, 4], ['left', -1.5, 1.9, -0.8, 5.5], ['right', 1.5, 1.9, -0.8, 5.5], ['lamp', -1.75, 1.42, 1.25, 4.5], ['rear', 0, 2.3, 2.1, 6], ['shelf', 2, 1.95, -1.7, 3]]) { const l = new T.PointLight('#fff', 0, far, 1.8); l.userData.at = [x, y, z]; points[k] = l; scene.add(l); }
  for (const y of [0.8, 1.3, 1.8]) scene.add(lay(box(1.86, 0.035, 0.36, shelfWood, 2.35, y, -D2 + 0.18), 1.1)); // the console shelves
}
const still = g => { g.traverse(o => { if (o.isMesh && !o.userData.kind) o.raycast = () => {}; }); return g; }; // taps go through scenery
let dressing = 0, mirror = null, bounce = null;
/** The room as its own reflections, taken from the middle of it. Leather, wood and glass pick up its lights. */
function reflect() {
  bounce ??= new T.PMREMGenerator(renderer); const hide = [inHand, marks, platesGroup].map(g => [g, g.visible]); for (const [g] of hide) g.visible = false; scene.environment = null;
  const next = bounce.fromScene(scene, 0.03, 0.1, 30, { size: 128, position: new T.Vector3(0, 1.5, 0.2) }); for (const [g, v] of hide) g.visible = v; mirror?.dispose(); mirror = next; scene.environment = mirror.texture; scene.environmentIntensity = 0.75; wake();
}
async function drawTheme() {
  const mine = ++dressing, look = lookNow(); await Promise.race([fetchScans(look.needs), new Promise(d => setTimeout(d, 9000))]); if (mine !== dressing) return;
  clear(shell); clear(extras); const L = look.lights; sky.color.set(L.sky[0]); sky.groundColor.set(L.sky[1]); sky.intensity = L.sky[2]; beam.color.set(L.key[0]); beam.intensity = L.key[1];
  for (const [k, l] of Object.entries(points)) { const [c, n, ...at] = L[k]; l.color.set(c); l.intensity = n; l.position.set(...(at.length ? at : l.userData.at)); }
  renderer.toneMappingExposure = look.exposure; strips.emissive.set(look.strips); halo.material.color.set(look.neon); halo.material.opacity = look.halo; edges.visible = !!look.edge; if (look.edge) edges.material.emissive.set(look.edge);
  look.shell(shell); shelfLight(shell, look.strips, look.edge, look.solid); drawWood(true); look.stand(shell, shelfWood); still(shell); drawSign(); drawRug(); drawPosters(); shade(); await drawSeats(); if (mine !== dressing) return; reflect();
  await drawProps(mine);
}
async function drawProps(mine = dressing) {
  clear(extras); if (room.props === false) { shade(); reflect(); return; } const g = new T.Group(); await lookNow().props(g); if (mine !== dressing || room.props === false) return; clear(extras); extras.add(still(g)); shade(); reflect();
}

/* ---------- The TV and the sign ---------- */
const tv = new T.Group(), screenMat = new T.MeshBasicMaterial({ color: '#fff', toneMapped: false }), screen = plane(2.2, 1.24, screenMat, 0, 0, 0.036); let tvAt = 0;
tv.position.set(0, 1.62, -D2 + 0.07); tv.add(box(2.28, 1.31, 0.06, dark, 0, 0, 0, 0.02), screen); screen.userData.kind = 'tv'; scene.add(tv);
const halo = new T.Mesh(new T.PlaneGeometry(3.6, 2.5), new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.55, map: paint(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 10, w / 2, w / 2, w / 2); r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#666'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, w, w); }) })); halo.position.set(0, 1.62, -D2 + 0.012); scene.add(halo);
const onTv = () => { const now = games.filter(e => e.status === 'playing' || (e.status === 'ongoing' && !e.paused)), list = now.length ? now : games.filter(e => e.status !== 'backlog'); return { now: !!now.length, list: list.sort((a, b) => when(b).localeCompare(when(a))).slice(0, now.length || 1) }; };
async function drawTv() {
  const { now, list } = onTv(), e = list[tvAt % (list.length || 1)], img = e && (await loadArt(e.id));
  screenMat.map?.dispose(); screenMat.map = paint(1024, 576, (g, w, h) => {
    if (!e) { g.fillStyle = '#1f56d8'; g.fillRect(0, 0, w, h); return; }
    if (img) fill(g, img, 0, 0, w, h); else { g.fillStyle = inks(e)[0]; g.fillRect(0, 0, w, h); }
    const s = g.createLinearGradient(0, h * 0.62, 0, h); s.addColorStop(0, '#0000'); s.addColorStop(1, '#000d'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd21f'; font(g, 26, 750); g.fillText(now ? 'Now playing' : 'Last played', 36, h - 78); g.fillStyle = '#fff'; font(g, 42); g.fillText(cut(g, e.title, w - 72), 36, h - 32);
  }); screenMat.needsUpdate = true; screen.userData.game = e?.id; wake();
}
const signMat = new T.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }), sign = plane(2.5, 0.52, signMat, 0, 2.62, -D2 + 0.05); scene.add(sign);
function drawSign() {
  const color = lookNow().neon; signMat.map?.dispose();
  signMat.map = paint(1280, 266, (g, w, h) => {
    const text = room.sign.trim(); if (!text) return; let size = 130; do { size -= 4; font(g, size, 700); } while (g.measureText(text).width > w - 120 && size > 40);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.shadowColor = color;
    for (const [blur, wide] of [[60, 10], [26, 8], [10, 6]]) { g.shadowBlur = blur; g.lineWidth = wide; g.strokeStyle = color; g.strokeText(text, w / 2, h / 2); }
    g.shadowBlur = 0; g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.strokeText(text, w / 2, h / 2);
  }); signMat.needsUpdate = true; points.neon.intensity = room.sign.trim() ? lookNow().lights.neon[1] : 0; wake();
}
async function drawWood(quiet) {
  const [, color, behind, grained, rough] = WOODS[room.wood ?? lookNow().wood] ?? WOODS.walnut; await fetchScans(['veneer']); const v = scan('veneer'); shelfWood.map = grained ? v.map : null; shelfWood.normalMap = grained ? v.normalMap : null; shelfWood.color.set(color); shelfWood.roughness = rough; shelfWood.needsUpdate = true; shelfBack.color.set(behind); wake(); if (!quiet) reflect();
}
/* ---------- Seats and rugs ---------- */
const DYES = ['#8f4a30', '#2a2d36', '#15161a', '#24407f', '#2f5d46', '#5a2a80', '#8c2f3b', '#cfc4b0'], seats = new T.Group(), rugs = new T.Group(); scene.add(seats, rugs);
const SEATS = {
  couch: ['Couch', (g, m) => {
    g.add(box(2.1, 0.26, 0.85, m, 0, 0.27, 0, 0.07), box(2.1, 0.5, 0.22, m, 0, 0.58, 0.36, 0.09), box(0.22, 0.42, 0.9, m, -1.05, 0.42, 0, 0.09), box(0.22, 0.42, 0.9, m, 1.05, 0.42, 0, 0.09), box(0.9, 0.14, 0.7, m, -0.47, 0.44, -0.05, 0.06), box(0.9, 0.14, 0.7, m, 0.47, 0.44, -0.05, 0.06), box(0.88, 0.36, 0.16, m, -0.47, 0.66, 0.22, 0.07), box(0.88, 0.36, 0.16, m, 0.47, 0.66, 0.22, 0.07)); g.children.forEach(o => lay(o)); g.children.slice(-2).forEach(o => { o.rotation.x = 0.16; });
    for (const x of [-0.95, 0.95]) for (const z of [-0.33, 0.33]) g.add(tube(0.025, 0.018, 0.15, trim, x, 0.075, z, 10)); g.add(under(2.8, 1.5, 0, 0, 0.7));
  }],
  chairs: ['Armchairs', (g, m) => { for (const s of [-1, 1]) { const c = new T.Group(); c.position.set(s * 0.72, 0, 0); c.rotation.y = s * 0.22; c.add(box(0.86, 0.24, 0.8, m, 0, 0.26, 0, 0.07), box(0.86, 0.58, 0.2, m, 0, 0.62, 0.33, 0.08), box(0.17, 0.4, 0.82, m, -0.4, 0.42, 0, 0.07), box(0.17, 0.4, 0.82, m, 0.4, 0.42, 0, 0.07), box(0.6, 0.13, 0.62, m, 0, 0.43, -0.06, 0.05)); c.children.forEach(o => lay(o)); for (const x of [-0.34, 0.34]) for (const z of [-0.3, 0.3]) c.add(tube(0.022, 0.016, 0.15, trim, x, 0.075, z, 10)); c.add(under(1.3, 1.3, 0, 0, 0.7)); g.add(c); } }],
  beanbags: ['Bean bags', (g, m) => { for (const [x, z, k, r] of [[-0.75, 0, 1.05, 0.18], [0.74, 0.06, 1, -0.2]]) { const b = beanbag(m); b.position.set(x, 0, z); b.scale.setScalar(k); b.rotation.y = r; g.add(b); } }],
  none: ['None', () => {}],
};
const rings = (g, w) => { for (const [r, a] of [[250, 0.55], [226, 0], [214, 0.35], [120, 0], [108, 0.4], [60, 0]]) { g.beginPath(); g.arc(w / 2, w / 2, r, 0, 7); g.fillStyle = '#fff'; g.fill(); g.fillStyle = `rgba(0,0,0,${a})`; g.fill(); } };
const grid = (g, w, h, n, test) => { const c = w / n; for (let y = 0; y < h / c; y++) for (let x = 0; x < n; x++) if (test(x, y)) g.fillRect(x * c, y * c, c + 0.5, c + 0.5); };
const RUGS = { // every pattern is drawn in white and shade, then dyed
  rings: ['Rings', 1.45, rings],
  stripes: ['Stripes', 0, (g, w, h) => { g.fillStyle = '#0007'; for (const [x, k] of [[0.05, 0.03], [0.14, 0.1], [0.3, 0.02], [0.36, 0.02], [0.44, 0.12], [0.62, 0.02], [0.68, 0.02], [0.76, 0.1], [0.92, 0.03]]) g.fillRect(x * w, 0, k * w, h); }],
  checks: ['Checks', 0, (g, w, h) => { g.fillStyle = '#0008'; grid(g, w, h, 12, (x, y) => (x + y) % 2); }],
  blocks: ['Blocks', 0, (g, w, h) => { g.fillStyle = '#0008'; grid(g, w, h, 24, (x, y) => { const a = x % 8, b = y % 8; return (b === 1 && a > 0 && a < 4) || (b === 2 && a === 2) || (a === 6 && b > 2 && b < 7) || (b === 6 && a > 1 && a < 4) || (b === 5 && (a === 1 || a === 2)); }); g.strokeStyle = '#0009'; g.lineWidth = 26; g.strokeRect(13, 13, w - 26, h - 26); }],
  plain: ['Plain', 0, (g, w, h) => { g.strokeStyle = '#0005'; g.lineWidth = 18; g.strokeRect(24, 24, w - 48, h - 48); }],
  none: ['None'],
};
let sitting = 0;
async function drawSeats() {
  const mine = ++sitting, own = SEATS[room.seats?.style], g = new T.Group(), look = lookNow();
  if (own) { const cloth = room.seats.style === 'beanbags' ? 'cord' : 'leather'; await fetchScans([cloth]); own[1](g, scan(cloth, room.seats.color ?? DYES[0], { rough: cloth === 'leather' ? 0.8 : 1, bump: 1.2 })); } else await look.seats(g);
  if (mine !== sitting || look !== lookNow()) return; clear(seats); seats.position.set(0, 0, 1.15); seats.add(still(g)); shade();
}
function drawRug() {
  const own = RUGS[room.rug?.style], [cloth, tint, size, w, d] = lookNow().rug; clear(rugs); let r;
  if (own && !own[2]) { wake(); return; }
  if (own) { const [, round, draw] = own, color = room.rug.color ?? tint, m = mat(new T.Color(color).multiplyScalar(0.7), 1, { map: paint(round ? 512 : 768, 512, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); draw(g, w, h); }) }); r = new T.Mesh(round ? new T.CircleGeometry(round, 64) : new T.PlaneGeometry(3.3, 2.2), m); r.rotation.x = -Math.PI / 2; r.position.set(0, 0.012, -0.55); rugs.add(r); }
  else { r = lay(box(w, 0.022, d, scan(cloth, tint, { bump: 1.6 }), 0, 0.009, -0.45, 0.01), size); r.castShadow = false; rugs.add(r, under(w * 1.12, d * 1.16, 0, -0.45, 0.5, 0.004)); rugs.children[1].raycast = () => {}; }
  r.receiveShadow = true; r.userData.kind = 'floor'; wake();
}

/* ---------- Bookcases ----------
   Four of them, two on each side wall, read left to right as you turn clockwise. A spot is a row (0 to 23) and a distance along it. */
const CASE = 1.86, INNER = 1.76, ROWS = 6, PITCH = 0.385, BASE = 0.15, TALL = 0.3, DEEP = 0.19, SHELF = 0.31, MID = -0.78;
const turn = [new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2)];
const along = (wall, u, y, out, to = new T.Vector3()) => to.set(wall ? W2 - out : out - W2, y, wall ? MID + u : MID - u);
const spot = (row, x) => { const c = Math.floor(row / ROWS); return { wall: c >> 1, u: (c % 2 ? CASE / 2 : -CASE / 2) - INNER / 2 + x, y: BASE + (ROWS - 1 - (row % ROWS)) * PITCH }; };
for (let c = 0; c < 4; c++) {
  const g = new T.Group(), wall = c >> 1, high = BASE + ROWS * PITCH; along(wall, c % 2 ? CASE / 2 : -CASE / 2, 0, 0, g.position); g.quaternion.copy(turn[wall]);
  const back = box(CASE, high, 0.02, shelfBack, 0, high / 2, 0.012); g.add(back);
  for (const s of [-1, 1]) g.add(box(0.05, high + 0.03, SHELF, shelfWood, s * (CASE / 2 - 0.025), high / 2, SHELF / 2));
  for (let r = 0; r <= ROWS; r++) g.add(box(CASE - 0.06, 0.032, SHELF, shelfWood, 0, BASE + r * PITCH - 0.018, SHELF / 2));
  g.add(box(CASE - 0.06, BASE - 0.03, 0.02, shelfWood, 0, (BASE - 0.03) / 2, SHELF - 0.04), box(CASE - 0.16, 0.012, 0.012, strips, 0, high - 0.045, SHELF - 0.03)); g.children.forEach(o => { if (o.material === shelfWood) lay(o, 1.1); });
  g.traverse(o => { o.userData.kind = 'case'; o.userData.wall = wall; }); scene.add(g); const s = under(2.1, 0.9, 0, 0, 0.75, 0.007); along(wall, c % 2 ? CASE / 2 : -CASE / 2, 0.007, 0.32, s.position); s.rotation.set(-Math.PI / 2, 0, Math.PI / 2); s.raycast = () => {}; scene.add(s);
}
/* A thin lit edge on every shelf, for the looks that have one. */
const edges = new T.InstancedMesh(new T.BoxGeometry(CASE - 0.06, 0.008, 0.006), shared(glow('#ff3fa4', 1.8)), 4 * ROWS); edges.raycast = () => {}; edges.visible = false; scene.add(edges);
for (let c = 0, v = new T.Vector3(), one = new T.Vector3(1, 1, 1); c < 4; c++) for (let r = 0; r < ROWS; r++) edges.setMatrixAt(c * ROWS + r, new T.Matrix4().compose(along(c >> 1, c % 2 ? CASE / 2 : -CASE / 2, BASE + (r + 1) * PITCH - 0.018, SHELF + 0.003, v), turn[c >> 1], one));

let shelf = null, spots = [], plates = [], platesGroup = new T.Group(), atlas, moving = null, thick = 0.06; scene.add(platesGroup);
const CELL = [64, 320];
/* A spine wears its game's own art, blurred right down to a 4 by 10 patch of colour. Each patch is worked out once, then kept on the server. */
const SW = 4, SH = 10; let patches = {}, spineCanvas = null;
const artId = e => { let h = 7; for (const c of e.art_url ?? '') h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36).slice(0, 8); };
const patchOf = e => { const p = e.art_url && patches[e.id]; return p && p.startsWith(`${artId(e)}.`) ? p.slice(p.indexOf('.') + 1) : null; };
const patchArt = new Map(); // decoded patches, as tiny canvases
function patchCanvas(e) {
  const p = patchOf(e); if (!p) return null; if (patchArt.has(p)) return patchArt.get(p); const c = document.createElement('canvas'); c.width = SW; c.height = SH; const g = c.getContext('2d'), d = g.createImageData(SW, SH), b = atob(p);
  for (let i = 0; i < SW * SH; i++) { for (let k = 0; k < 3; k++) d.data[i * 4 + k] = b.charCodeAt(i * 3 + k); d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); patchArt.set(p, c); return c;
}
function makePatch(img) { // squeeze in steps so every part of the picture counts, then lift the colour and keep it dark enough for white lettering
  const a = document.createElement('canvas'); a.width = 64; a.height = 100; const g = a.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; fill(g, img, 0, 0, 64, 100);
  const px = g.getImageData(0, 0, 64, 100).data, out = new Uint8Array(SW * SH * 3), cw = 64 / SW, ch = 100 / SH;
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const s = [0, 0, 0]; for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) for (let k = 0; k < 3; k++) s[k] += px[((y * ch + j) * 64 + x * cw + i) * 4 + k]; let c = s.map(v => v / (cw * ch)); const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    c = c.map(v => l + (v - l) * 1.6); const cap = l > 112 ? 112 / l : l < 26 ? 1.35 : 1; c.forEach((v, k) => { out[(y * SW + x) * 3 + k] = clamp(Math.round(v * cap), 0, 255); });
  }
  return btoa(String.fromCharCode(...out));
}
const smear = (g, c, x, y, w, h) => { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0.5, 0.5, SW - 1, SH - 1, x, y, w, h); };
/** Work through the games that have no patch yet, nearest the front of the shelves first. Only the first visit has much to do. */
async function dyeSpines() {
  const todo = games.map((e, i) => ({ e, i })).filter(({ e }) => e.art_url && !patchOf(e)).sort((a, b) => (spots[a.i].on ? spots[a.i].at.row : 99) - (spots[b.i].on ? spots[b.i].at.row : 99)); if (!todo.length) return; let fresh = {}, drawn = [], left = todo.length;
  const flush = async () => { const f = fresh, d = drawn; fresh = {}; drawn = []; for (const i of d) drawSpine(i); atlas.needsUpdate = true; wake(); if (Object.keys(f).length) await api('cave/spines', 'POST', f).catch(() => {}); };
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (todo.length) {
      while (document.hidden || moving || held) await new Promise(r => setTimeout(r, 400));
      const { e, i } = todo.shift() ?? {}; if (!e) return; const img = await loadImage(`/api/entries/${e.id}/art`); left--;
      if (img) { try { patches[e.id] = fresh[e.id] = `${artId(e)}.${makePatch(img)}`; drawn.push(i); } catch {} }
      if (drawn.length >= 40) await flush();
    }
  })); await flush();
}
let drawSpine = () => {};
/** Every spine is drawn once into one big picture, so the whole library is a single draw call. */
function buildGames() {
  const cols = 64, rows = Math.ceil(games.length / cols) || 1, k = rows > 12 ? 12 / rows : 1, cw = Math.round(CELL[0] * k), ch = Math.round(CELL[1] * k);
  atlas = paint(cols * cw, rows * ch, g => {
    g.textBaseline = 'middle';
    drawSpine = i => {
      const e = games[i], soft = patchCanvas(e), x = (i % cols) * cw, y = Math.floor(i / cols) * ch, [bg, ink] = inks(e), on = soft ? '#fff' : ink; g.save(); g.translate(x, y); g.scale(k, k); g.beginPath(); g.rect(0, 0, 64, 320); g.clip();
      g.fillStyle = bg; g.fillRect(0, 0, 64, 320); if (soft) smear(g, soft, 0, 30, 64, 290); g.fillStyle = band(e); g.fillRect(0, 0, 64, 30); g.fillStyle = '#0002'; g.fillRect(56, 0, 8, 320); g.fillStyle = '#fff2'; g.fillRect(0, 0, 4, 320);
      if (e.rating != null) { g.fillStyle = '#ffd21f'; g.fillRect(14, 280, 36, 26); g.fillStyle = '#15171c'; g.textAlign = 'center'; font(g, 20); g.fillText(e.rating, 32, 294); }
      g.fillStyle = on; if (soft) { g.shadowColor = '#000c'; g.shadowBlur = 5; } g.textAlign = 'left'; g.translate(33, 42); g.rotate(Math.PI / 2); let size = 34; const room = e.rating != null ? 230 : 262; do { size -= 1; font(g, size, 750); } while (size > 19 && g.measureText(e.title).width > room); g.fillText(cut(g, e.title, room), 0, 0); g.restore();
    }; games.forEach((_, i) => drawSpine(i));
  });
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const geo = new T.BoxGeometry(1, TALL, DEEP), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) if (i < 16 || i > 19) uv.setXY(i, 0.5, 0.012); // only the front face shows the spine
  const at = new Float32Array(games.length * 4); games.forEach((_, i) => at.set([(i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / rows, 1 / cols, 1 / rows], i * 4)); geo.setAttribute('cell', new T.InstancedBufferAttribute(at, 4));
  const m = shared(new T.MeshStandardMaterial({ map: atlas, roughness: 0.42 }));
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = cell.xy + uv * cell.zw;'); };
  shelf = new T.InstancedMesh(geo, m, games.length); shelf.castShadow = shelf.receiveShadow = true; shelf.frustumCulled = false; shelf.userData.kind = 'game'; scene.add(shelf);
  spots = games.map(() => ({ pos: new T.Vector3(0, 1.4, 0), q: turn[0].clone(), size: 0, on: false }));
}
const groupsOf = () => { const [, of, sort] = SORTS[room.sort], m = new Map(); for (const e of games.filter(e => room.backlog || e.status !== 'backlog')) m.set(of(e), [...(m.get(of(e)) ?? []), e]); return sort([...m.keys()]).map(name => ({ name, list: m.get(name).sort(byTitle) })); };
function arrange(groups, t) {
  const out = [], tabs = []; let row = 0, x = 0;
  for (const { name, list } of groups) {
    const lw = Math.max(0.12, Math.min(0.5, name.length * 0.03 + 0.05)); if (x > 0) x += 0.07; if (x + Math.max(lw, t * Math.min(3, list.length)) > INNER) { row++; x = 0; }
    tabs.push({ name, count: list.length, row, x, lw }); const [r0, x0] = [row, x];
    for (const e of list) { if (x + t > INNER) { row++; x = 0; } out.push({ e, row, x: x + t / 2 }); x += t; }
    if (row === r0) x = Math.max(x, x0 + lw);
  }
  return { out, tabs, rows: row + 1 };
}
function fillShelves(first) {
  const groups = groupsOf(); let t = 0.064, a = arrange(groups, t); while (a.rows > 4 * ROWS && t > 0.012) { t -= 0.002; a = arrange(groups, t); }
  thick = t; const index = new Map(games.map((e, i) => [e.id, i])), used = new Set();
  const from = spots.map(s => ({ pos: s.pos.clone(), q: s.q.clone(), size: s.size }));
  a.out.forEach(({ e, row, x }, n) => { const i = index.get(e.id), s = spots[i], p = spot(row, x); used.add(i); along(p.wall, p.u, p.y + TALL / 2, 0.05 + DEEP / 2 + 0.02, s.pos); s.q.copy(turn[p.wall]); s.size = t - 0.003; s.on = true; s.at = { ...p, row, x }; s.delay = (n / a.out.length) * 0.5; });
  spots.forEach((s, i) => { if (!used.has(i)) { s.size = 0; s.on = false; s.delay = 0; } });
  if (first) from.forEach((f, i) => { f.pos.copy(spots[i].pos); f.q.copy(spots[i].q); f.size = 0; });
  clear(platesGroup); plates = a.tabs.map(p => ({ ...p, ...spot(p.row, p.x) }));
  for (const p of plates) {
    const m = new T.MeshStandardMaterial({ roughness: 0.5, map: paint(Math.round(p.lw * 900), 45, (g, w, h) => { g.fillStyle = '#ffd21f'; g.fillRect(0, 0, w, h); g.fillStyle = '#15171c'; g.textBaseline = 'middle'; font(g, 31); g.fillText(p.name, 10, h / 2 + 2); }) });
    const s = plane(p.lw, 0.05, m); along(p.wall, p.u + p.lw / 2, p.y - 0.024, SHELF + 0.004, s.position); s.quaternion.copy(turn[p.wall]); s.userData.kind = 'case'; platesGroup.add(s);
  }
  moving = { from, start: performance.now(), first }; if (calm) moving.start -= 5000; wake(2600); 
}
const M = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(1, 1, 1);
const place = i => { const s = spots[i], out = held?.i === i && !held.from; shelf.setMatrixAt(i, M.compose(s.pos, s.q, S.set(out ? 0.0001 : Math.max(s.size, 0.0001), out || !s.size ? 0.0001 : 1, 1))); };
function moveGames(now) {
  if (!moving) return; const t = (now - moving.start) / 1000; let done = true;
  spots.forEach((s, i) => {
    const f = moving.from[i], k = clamp((t - s.delay) / (moving.first ? 0.45 : 0.9), 0, 1), e = ease(k); if (k < 1) done = false;
    P.lerpVectors(f.pos, s.pos, e); const arc = Math.sin(Math.PI * e) * (f.pos.distanceTo(s.pos) > 0.02 || moving.first ? 1 : 0); P.x -= Math.sign(P.x) * arc * (moving.first ? 0.12 : 0.55); Q.slerpQuaternions(f.q, s.q, e);
    const size = f.size + (s.size - f.size) * e, y = f.size && s.size ? 1 : s.size ? e : 1 - e; shelf.setMatrixAt(i, M.compose(P, Q, S.set(Math.max(size, 0.0001), Math.max(y, 0.0001), 1)));
  });
  shelf.instanceMatrix.needsUpdate = true;
  if (done) { moving = null; spots.forEach((_, i) => place(i)); shelf.instanceMatrix.needsUpdate = true; shelf.computeBoundingSphere(); shade(); }
}

/* ---------- Picking up a game ---------- */
function coverOn(g, w, h, e, img, real) {
  const FB = PLACE.band;
  if (real) fill(g, img, 0, FB, w, h - FB); else tall(g, img, e, w, h, FB); g.fillStyle = band(e); g.fillRect(0, 0, w, FB); g.fillStyle = '#fff'; font(g, 25); g.textBaseline = 'middle'; g.fillText(e.platform ?? '', 20, FB / 2 + 1);
  if (real) { const s = g.createLinearGradient(0, 0, 18, 0); s.addColorStop(0, '#0007'); s.addColorStop(0.6, '#fff3'); s.addColorStop(1, '#0000'); g.fillStyle = s; g.fillRect(0, 0, 18, h); return; } // the fold by the spine
  if (e.rating != null) { g.fillStyle = '#ffd21f'; g.fillRect(38, h - 122, 96, 84); g.fillStyle = '#15171c'; font(g, 54); g.textAlign = 'center'; g.fillText(e.rating, 86, h - 77); g.textAlign = 'left'; }
  g.fillStyle = img ? '#fff' : inks(e)[1]; font(g, 32, 700); g.fillText(e.completed ? '100%' : STATUS[e.status], e.rating != null ? 156 : 38, h - 78);
}
let held = null; const inHand = new T.Group(); scene.add(inHand);
async function hold(i, from) { // from: where it stands on display, when it isn't taken off a bookcase
  if (held) { letGo(true); }
  const e = games[i], s = spots[i], thin = from ? 0.028 : s.size, // as thick in the hand as on the shelf
     blank = mat(patchOf(e) ? `rgb(${[0, 1, 2].map(k => atob(patchOf(e)).charCodeAt(60 + k)).join()})` : inks(e)[0], 0.45), front = new T.MeshStandardMaterial({ roughness: 0.35 }), back = new T.MeshStandardMaterial({ roughness: 0.5 }), side = new T.MeshStandardMaterial({ roughness: 0.42 });
  side.map = atlas.clone(); side.map.repeat.set(1 / 64, 1 / Math.ceil(games.length / 64)); side.map.offset.set((i % 64) / 64, 1 - (Math.floor(i / 64) + 1) / Math.ceil(games.length / 64)); side.map.needsUpdate = true;
  clear(inHand); inHand.add(new T.Mesh(new T.BoxGeometry(DEEP, TALL, thin), [blank, side, blank, blank, front, back]));
  held = { i, e, from, t: 0, spin: 0, turn: 0, out: true }; from?.hide(true); place(i); shelf.instanceMatrix.needsUpdate = true;
  const { w: FW, h: FH, band: FB } = PLACE;
  const draw = (img, real) => { front.map?.dispose(); front.map = paint(FW, FH, (g, w, h) => {
    coverOn(g, w, h, e, img, real);
  }); front.needsUpdate = true; wake(); };
  back.map = paint(FW, FH, (g, w, h) => {
    const [bg, ink] = inks(e), soft = patchCanvas(e), on = soft ? '#fff' : ink; g.fillStyle = bg; g.fillRect(0, 0, w, h); if (soft) smear(g, soft, 0, 0, w, h); g.fillStyle = band(e); g.fillRect(0, 0, w, FB); g.fillStyle = on; g.textBaseline = 'top'; let y = 100;
    for (const [k, v] of [['Started', nice(e.started ?? (e.start_year ? `${e.start_year}-00-00` : null), e)], ['Finished', nice(e.finished, e)], ['Hours', e.hours], ['Metacritic', e.metacritic], ['Genres', e.genres?.join(', ')]]) if (v) { g.globalAlpha = 0.75; font(g, 24, 600); g.fillText(k, 38, y); g.globalAlpha = 1; font(g, 36, 750); g.fillText(cut(g, String(v), w - 76), 38, y + 30); y += 92; }
    if (e.notes) { font(g, 26, 550); for (const l of lines(g, e.notes.replace(/\s+/g, ' '), w - 76, Math.max(1, Math.floor((h - y - 30) / 36)))) { g.fillText(l, 38, y + 8); y += 36; } }
  });
  draw(null);
  const facts = [e.platform, e.completed ? '100%' : STATUS[e.status], e.rating != null ? `${e.rating}/10` : '', e.hours ? `${e.hours} h` : ''].filter(Boolean).join(' · ');
  $('#card').innerHTML = `<h1>${esc(e.title)}</h1><p>${esc(facts)}</p><div class="row"><button class="btn main" data-do="back">Put back</button><button class="btn" data-do="flip">Flip</button><a class="btn" href="/?game=${e.id}#library">Open</a></div>`;
  $('#card').hidden = false; $('#dock').hidden = true; showSticks(); wake(900);
  const real = await loadCover(e.id); if (held?.i !== i) return; if (real) return draw(real, true);
  const img = await loadArt(e.id); if (held?.i === i && img) draw(img);
}
function letGo(now) {
  if (!held) return; $('#card').hidden = true; $('#dock').hidden = editing != null; $('#sticks').hidden = !touchy || editing != null;
  if (now) { const { i, from } = held; held = null; from?.hide(false); clear(inHand); place(i); shelf.instanceMatrix.needsUpdate = true; } else { held.out = false; held.turn = Math.round(held.turn / (2 * Math.PI)) * 2 * Math.PI; }
  wake(900);
}
const facing = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2), up = new T.Vector3(0, 1, 0), A = new T.Vector3(), B = new T.Quaternion(), C = new T.Quaternion();
function moveHeld(dt) {
  if (!held) return; held.t = clamp(held.t + (held.out ? dt : -dt) / (calm ? 0.01 : 0.55), 0, 1); if (!held.out && held.t === 0) { letGo(true); return; }
  held.spin += (held.turn - held.spin) * (1 - Math.exp(-dt * 12)); const e = ease(held.t), s = held.from ?? spots[held.i], tallView = innerHeight > innerWidth;
  A.set(0, tallView ? 0.075 : 0.05, tallView ? -0.56 : -0.62).applyQuaternion(camera.quaternion).add(camera.position); inHand.position.lerpVectors(s.pos, A, e);
  if (held.from) { B.copy(s.q); inHand.scale.setScalar(s.k + (1 - s.k) * e); } else { B.copy(s.q).multiply(facing); inHand.scale.setScalar(1); } C.copy(camera.quaternion).multiply(Q.setFromAxisAngle(up, held.spin)); inHand.quaternion.slerpQuaternions(B, C, e); if (held.t < 1 || Math.abs(held.turn - held.spin) > 0.001) wake();
}

/* ---------- On display: what's being played, under the TV, and a cabinet for everything finished 100% ---------- */
const stage = { now: new T.Group(), best: new T.Group() }, gold = shared(new T.MeshStandardMaterial({ color: '#e9b84e', metalness: 1, roughness: 0.24, envMapIntensity: 1.6 })), lacquer = shared(mat('#17141a', 0.8, { envMapIntensity: 0.4 })), glassy = shared(new T.MeshStandardMaterial({ color: '#cfe0ea', roughness: 0.08, transparent: true, opacity: 0.22, depthWrite: false })), ember = shared(glow('#ffd98a', 2.2)), warmth = new T.PointLight('#ffdf9e', 0, 4.5, 1.6);
stage.now.position.set(0, 0, FRONT); stage.best.position.set(0, 0, D2); stage.best.rotation.y = Math.PI; warmth.position.set(0, 2.75, 1.2); scene.add(stage.now, stage.best, warmth);
const cabinetOn = () => room.cabinet !== false, shows = [], faces = new Map(), waitingFaces = []; let facing_ = 0;
/** A game's cover as a material. Plain at first, then its real cover, a few at a time. Kept, so redrawing a display is instant. */
function faceOf(e) {
  const key = `${e.id}|${artId(e)}|${e.rating}|${e.completed}`; if (faces.has(key)) return faces.get(key); const m = shared(new T.MeshStandardMaterial({ roughness: 0.62, emissive: '#fff', emissiveIntensity: 0.16 })), { w, h } = PLACE;
  const draw = (img, real) => { m.map?.dispose(); m.map = m.emissiveMap = paint(w / 2, h / 2, g => { g.scale(0.5, 0.5); coverOn(g, w, h, e, img, real); }); m.map.anisotropy = 8; m.needsUpdate = true; wake(); }; draw(null); faces.set(key, m);
  waitingFaces.push(async () => { const real = await loadCover(e.id); if (real) return draw(real, true); const img = await loadArt(e.id); if (img) draw(img); }); if (facing_ < 4) nextFace(); return m;
}
async function nextFace() { facing_++; while (waitingFaces.length) await waitingFaces.shift()().catch(() => {}); facing_--; }
const plastic = new Map(), shellOf = e => { const c = band(e); if (!plastic.has(c)) plastic.set(c, shared(mat(c, 0.4))); return plastic.get(c); };
/** A case standing cover-out. y is what it stands on. */
function standing(e, k, x, y, z, lean = -0.07, turnBy = 0) {
  const g = new T.Group(), b = new T.Mesh(new T.BoxGeometry(DEEP, TALL, 0.028), shellOf(e)); b.receiveShadow = true; g.add(b, plane(DEEP - 0.002, TALL - 0.002, faceOf(e), 0, 0, 0.0146)); g.scale.setScalar(k); g.position.set(x, y + (TALL * k) / 2, z); g.rotation.set(lean, turnBy, 0, 'YXZ');
  g.traverse(o => Object.assign(o.userData, { kind: 'show', game: e.id, stand: g })); return g;
}
const plate = (text, w, h, { bg = '#ffd21f', ink = '#15171c', size = 0.66 } = {}) => plane(w, h, new T.MeshStandardMaterial({ roughness: 0.45, map: paint(Math.round(w * 1400), Math.round(h * 1400), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'center'; font(g, H * size, 750); g.fillText(cut(g, text, W - H * 0.5), W / 2, H / 2 + H * 0.04); }) }));
/** The outline of a case that isn't here yet. */
let outline; const ghost = (text, k, x, y, z) => { const p = plane(DEEP * k, TALL * k, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.85, map: paint(190, 300, (g, w, h) => { g.strokeStyle = '#ffd98a'; g.lineWidth = 5; g.setLineDash([16, 12]); g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#ffd98a'; g.textAlign = 'center'; g.textBaseline = 'middle'; font(g, 34, 700); text.split(' ').forEach((t, i, a) => g.fillText(t, w / 2, h / 2 + (i - (a.length - 1) / 2) * 40)); }) }), x, y + (TALL * k) / 2, z); p.raycast = () => {}; return p; };
const quiet = o => { o.raycast = () => {}; o.castShadow = false; return o; };

/** Under the TV. It works round any consoles on the stand, and turns the cases like records in a crate when there are many. */
function drawNow() {
  const g = stage.now, playing = games.filter(e => e.status === 'playing' || (e.status === 'ongoing' && !e.paused)).sort((a, b) => (a.status === 'ongoing') - (b.status === 'ongoing') || when(b).localeCompare(when(a))).slice(0, 24); clear(g); if (room.nowShelf === false) { shade(); return; }
  const Y = 0.643, k = 0.93, taken = [9, 10, 11].filter(i => room.consoles[i]).map(i => CONSOLE_AT[i][0]); let free = [[-1.1, 1.1]]; for (const x of taken) free = free.flatMap(([a, b]) => [[a, Math.min(b, x - 0.25)], [Math.max(a, x + 0.25), b]]).filter(([a, b]) => b - a > 0.17); if (!free.length) free = [[-1.1, 1.1]];
  g.add(lay(box(2.26, 0.022, 0.135, shelfWood, 0, Y - 0.011, 0.068, 0.004), 1.1), box(2.2, 0.006, 0.006, strips, 0, Y - 0.026, 0.12), spill(2.26, 0.17, strips.emissive.getStyle(), 0.4, 0, Y - 0.11, 0.05), box(2.2, 0.008, 0.008, dark, 0, Y + 0.004, 0.126)); g.children.forEach(quiet);
  const n = playing.length || 1; let step = 0.27; const room_ = s => free.map(([a, b]) => Math.floor((b - a + 0.02) / s)); while (step > 0.075 && room_(step).reduce((a, b) => a + b, 0) < n) step -= 0.005;
  const turned = step < 0.195 ? Math.acos(clamp(step / 0.21, 0.35, 1)) : 0, holds = room_(step), spread = free.map(() => 0); for (let i = 0, f = 0; i < n; i++) { for (let t = 0; t < free.length && spread[f % free.length] >= holds[f % free.length]; t++) f++; spread[f % free.length]++; if (free.length > 1) f++; }
  const at = free.flatMap(([a, b], f) => Array.from({ length: spread[f] }, (_, i) => (a + b) / 2 + (i - (spread[f] - 1) / 2) * step)); // each stretch of shelf is filled from its middle
  if (!playing.length) g.add(ghost('Start a game', k, at[0], Y, 0.06)); playing.forEach((e, i) => { if (at[i] != null) g.add(standing(e, k, at[i], Y, turned ? 0.075 : 0.07, turned ? 0 : -0.08, turned)); });
  shade();
}

/** How the cabinet is laid out for n games. It always leaves a place for the next one. Three on the podium, then rows of covers, which get smaller to
    fit more. When even small ones don't fit, the lower rows turn spine-out, and there's room for hundreds. */
const WIDE = 2.64, RISE = 1.15;
function layout(n) {
  const rest = Math.max(0, n - 3) + 1, fits = k => [Math.floor(WIDE / (DEEP * k + 0.062)), Math.floor(RISE / (TALL * k + 0.075))];
  for (const k of [1.2, 1, 0.86, 0.7]) { const [across, down] = fits(k); if (across * down >= rest) return { k, across, rows: Math.max(k === 1.2 ? 1 : 2, Math.ceil(rest / across)), spines: 0, thin: 0 }; }
  const k = 0.86, [across] = fits(k); for (const [rows, spines] of [[2, 1], [1, 2], [0, 3]]) { const left = rest - rows * across, thin = Math.min(0.034, (WIDE * spines) / (left + spines)); if (thin >= 0.024 || !rows) return { k, across, rows, spines, thin: Math.max(0.008, thin) }; }
}
const bestOnes = () => { const seen = new Map(); for (const e of games) if (e.completed) { const key = e.title.toLowerCase(), old = seen.get(key); if (!old || (e.rating ?? -1) > (old.rating ?? -1)) seen.set(key, e); } return [...seen.values()].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || when(b).localeCompare(when(a))); };
function drawBest() {
  const g = stage.best, list = bestOnes(), n = list.length; clear(g); warmth.intensity = cabinetOn() ? 3 : 0; if (!cabinetOn()) { shade(); return; }
  const put = (...o) => o.forEach(x => g.add(quiet(x))), W = 2.84, F = 0.3; let known = null; try { known = JSON.parse(localStorage.getItem('cave-100')); } catch {} const fresh = e => known && !known.includes(e.id);
  // the cabinet: wood below, black lacquer and gold above
  put(lay(box(W, 0.84, F, shelfWood, 0, 0.46, F / 2, 0.006), 1.1), box(W - 0.06, 0.05, F - 0.05, lacquer, 0, 0.025, F / 2 - 0.02), box(W + 0.03, 0.03, F + 0.03, lacquer, 0, 0.895, F / 2 + 0.01, 0.004), box(W + 0.034, 0.008, F + 0.036, gold, 0, 0.876, F / 2 + 0.01), box(W, 1.96, 0.02, lacquer, 0, 1.89, 0.012), box(W + 0.03, 0.05, F + 0.03, lacquer, 0, 2.885, F / 2 + 0.01, 0.004), box(W + 0.034, 0.01, F + 0.036, gold, 0, 2.857, F / 2 + 0.01));
  for (const s of [-1, 1]) put(box(0.035, 1.96, F, lacquer, s * (W / 2 - 0.0175), 1.89, F / 2), box(0.012, 1.94, 0.012, gold, s * (W / 2 - 0.0175), 1.88, F + 0.003), box(0.008, 1.8, 0.008, ember, s * (W / 2 - 0.045), 1.84, 0.03));
  for (const x of [-W / 4, 0, W / 4]) put(box(0.006, 0.76, 0.004, lacquer, x, 0.46, F + 0.001)); for (const x of [-0.78, -0.64, 0.64, 0.78]) put(box(0.012, 0.16, 0.016, gold, x, 0.6, F + 0.01, 0.004)); put(box(W - 0.1, 0.008, 0.01, ember, 0, 0.052, F - 0.03), box(W - 0.12, 0.008, 0.01, ember, 0, 2.828, F - 0.05));
  const sign = plane(1.5, 0.23, new T.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, map: paint(1200, 184, (c, w, h) => { const gild = c.createLinearGradient(0, 30, 0, h - 20); gild.addColorStop(0, '#fff3c9'); gild.addColorStop(0.5, '#ffcf5c'); gild.addColorStop(1, '#d9962a'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = c.strokeStyle = gild; c.shadowColor = '#ffae2b'; c.shadowBlur = 34; font(c, 128, 850); c.fillText('100%', w / 2, h / 2 + 4); c.shadowBlur = 14; c.lineWidth = 5; c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(w / 2 + s * 225, h / 2); c.lineTo(w / 2 + s * 400, h / 2); c.stroke(); } font(c, 40, 650); c.fillText(n ? String(n) : '', w / 2 - 470, h / 2 + 3); c.fillText(n ? (n === 1 ? 'game' : 'games') : '', w / 2 + 480, h / 2 + 3); }) }), 0, 2.735, 0.05); put(sign);
  // the podium
  const P0 = 2.105, blocks = [[0, 1.24, 0.045], [-0.62, 1.12, 0.02], [0.62, 1.12, 0.02]]; put(box(W - 0.08, 0.014, F - 0.07, glassy, 0, P0 - 0.007, F / 2 - 0.02), box(W - 0.08, 0.01, 0.008, gold, 0, P0 - 0.006, F - 0.052), spill(W - 0.1, 0.62, '#ffc764', 0.2, 0, 2.5, 0.024));
  blocks.forEach(([x, k, up], i) => { const e = list[i]; put(tube(0.17, 0.18, up, gold, x, P0 + up / 2, 0.14, 40), spotlit(x, 0.56, 0.53, 2.37, 0.75)); if (e) { const c = standing(e, k, x, P0 + up, 0.14); g.add(c); if (e.rating != null) { const t = plate(String(e.rating), 0.1, 0.05, { bg: '#e9b84e' }); t.position.set(x + DEEP * k * 0.5 + 0.085, P0 + 0.028, 0.2); put(t); } if (fresh(e)) badge(c, k); } else put(ghost(i === n ? 'Next' : '', k, x, P0 + up, 0.14)); });
  // the rows below it
  const { k, across, rows, spines, thin } = layout(n), tiers = rows + spines, pitch = RISE / tiers, stands = [], rest = list.slice(3), step = WIDE / across, badgeAll = [];
  for (let t = 0; t < tiers; t++) { const y = 0.93 + (tiers - 1 - t) * pitch; if (t < tiers - 1) put(box(W - 0.08, 0.012, F - 0.07, glassy, 0, y - 0.006, F / 2 - 0.02), box(W - 0.08, 0.009, 0.008, gold, 0, y - 0.005, F - 0.052)); put(spill(W - 0.1, pitch * 0.92, '#ffb84a', 0.2, 0, y + pitch * 0.52, 0.024)); }
  for (let i = 0; i < rows * across; i++) { const t = Math.floor(i / across), x = ((i % across) - (across - 1) / 2) * step, y = 0.93 + (tiers - 1 - t) * pitch, e = rest[i]; stands.push([x, y + 0.006, 0.125 + 0.02 * k, k]); if (e) { const c = standing(e, k, x, y + 0.012, 0.12); g.add(c); if (fresh(e)) badge(c, k); } else if (i === rest.length && n >= 3) put(ghost('Next', k, x, y + 0.012, 0.12)); }
  const feet = new T.InstancedMesh(new T.BoxGeometry(0.13, 0.012, 0.07), gold, Math.max(1, stands.length)), m = new T.Matrix4(), one = new T.Quaternion(); stands.forEach(([x, y, z, q], i) => feet.setMatrixAt(i, m.compose(new T.Vector3(x, y, z), one, new T.Vector3(q, 1, 1)))); feet.count = stands.length; put(feet);
  if (spines) { // the same spines as the bookcases, on gold
    const back = rest.slice(rows * across), index = new Map(games.map((e, i) => [e.id, i])), cells = shelf.geometry.attributes.cell, geo = shelf.geometry.clone(), per = Math.ceil((back.length + 1) / spines), own = new Float32Array(back.length * 4), row = new T.InstancedMesh(geo, shelf.material, back.length);
    const sit = i => new T.Vector3(-WIDE / 2 + thin * ((i % per) + 0.5), 0.93 + (spines - 1 - Math.floor(i / per)) * pitch + (TALL * 0.96) / 2 + 0.004, 0.13); back.forEach((e, i) => { const c = index.get(e.id) * 4; own.set(cells.array.slice(c, c + 4), i * 4); row.setMatrixAt(i, m.compose(sit(i), one, new T.Vector3(thin - 0.002, 0.96, 1))); }); geo.setAttribute('cell', new T.InstancedBufferAttribute(own, 4)); row.frustumCulled = false; Object.assign(row.userData, { kind: 'show', list: back }); g.add(row);
  }
  try { localStorage.setItem('cave-100', JSON.stringify(list.map(e => e.id))); } catch {} shade();
}
const spotlit = (x, w, h, y, strength) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, color: '#ffd994', opacity: strength, map: paint(96, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'none'; for (let i = 0; i < 26; i++) { const k = i / 25, half = 0.48 - k * 0.4; g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,255,255,.045)'; g.beginPath(); g.moveTo(w * (0.5 - half * 0.28), 0); g.lineTo(w * (0.5 + half * 0.28), 0); g.lineTo(w * (0.5 + half), h); g.lineTo(w * (0.5 - half), h); g.fill(); } const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0000'); s.addColorStop(0.55, '#0006'); s.addColorStop(1, '#000'); g.globalCompositeOperation = 'source-over'; g.fillStyle = s; g.fillRect(0, 0, w, h); }) })).translateX(x).translateY(y).translateZ(0.03);
const badge = (c, k) => { const t = plate('New', 0.09, 0.034); t.position.set(-0.04, 0.125, 0.017); t.rotation.z = 0.12; t.raycast = () => {}; c.add(t); };
/** Take a game off a display. */
function takeDown(h) {
  const u = h.object.userData, e = u.list ? u.list[h.instanceId] : find(u.game), i = games.indexOf(e); if (i < 0) return; const o = u.stand ?? h.object, pos = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), m = new T.Matrix4();
  if (u.list) { o.getMatrixAt(h.instanceId, m); const was = m.clone(), n = h.instanceId; m.premultiply(o.matrixWorld).decompose(pos, q, s); hold(i, { pos, q: q.multiply(facing), k: 0.96, hide: gone => { o.setMatrixAt(n, gone ? new T.Matrix4().makeScale(0, 0, 0) : was); o.instanceMatrix.needsUpdate = true; } }); }
  else { o.matrixWorld.decompose(pos, q, s); hold(i, { pos, q, k: s.x, hide: gone => { o.visible = !gone; } }); }
}

/* ---------- Consoles: original designs, coloured and named by whoever lives here ---------- */
let playScreen; const lit = () => (playScreen ??= shared(new T.MeshBasicMaterial({ toneMapped: false, map: paint(96, 64, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#2b2f77'); s.addColorStop(1, '#ff7b54'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe08a'; g.fillRect(60, 14, 14, 14); g.fillStyle = '#1b1f4a'; for (let x = 0; x < w; x += 8) g.fillRect(x, h - 14 - Math.round((Math.sin(x / 9) + 1.2) * 7), 8, 40); g.fillStyle = '#7df0a8'; g.fillRect(0, h - 10, w, 10); g.fillStyle = '#fff'; g.fillRect(24, h - 20, 7, 10); }) })));
const KINDS = {
  tower: ['Tower', (g, m, a) => { g.add(box(0.2, 0.02, 0.2, dark, 0, 0.01, 0, 0.008), box(0.15, 0.36, 0.17, m, 0, 0.2, 0, 0.035)); for (let i = 0; i < 9; i++) g.add(box(0.153, 0.006, 0.12, dark, 0, 0.23 + i * 0.015, 0.03)); g.add(box(0.012, 0.2, 0.006, a, 0.045, 0.13, 0.086), box(0.05, 0.006, 0.006, dark, -0.02, 0.1, 0.086)); }],
  deck: ['Disc deck', (g, m, a) => { g.add(box(0.44, 0.075, 0.28, m, 0, 0.052, 0, 0.018), box(0.3, 0.01, 0.2, dark, -0.04, 0.093, -0.01, 0.004), box(0.2, 0.007, 0.006, dark, -0.09, 0.062, 0.141), box(0.4, 0.007, 0.006, a, 0, 0.032, 0.141)); for (const x of [-0.17, 0.17]) g.add(box(0.05, 0.015, 0.2, dark, x, 0.008)); g.add(tube(0.013, 0.013, 0.008, a, 0.17, 0.092, 0.08)); }],
  cartridge: ['Cartridge box', (g, m) => { g.add(box(0.36, 0.07, 0.26, m, 0, 0.04, 0, 0.02), box(0.24, 0.045, 0.14, m, 0, 0.09, -0.04, 0.012), box(0.15, 0.13, 0.03, mat('#ffd21f', 0.6), 0, 0.165, -0.04, 0.006), box(0.1, 0.06, 0.004, mat('#b6284a'), 0, 0.18, -0.0235)); for (const x of [-0.12, 0.12]) g.add(box(0.05, 0.014, 0.028, mat(x < 0 ? '#1f56d8' : '#d8101f', 0.5), x, 0.079, 0.075, 0.005)); for (const x of [-0.08, 0.08]) { const p = tube(0.022, 0.022, 0.01, dark, x, 0.038, 0.13); p.rotation.x = Math.PI / 2; g.add(p); } }],
  lid: ['Pop-top', (g, m, a) => { g.add(box(0.3, 0.085, 0.27, m, 0, 0.05, 0, 0.03), tube(0.112, 0.118, 0.022, m, 0, 0.1, -0.012, 48), tube(0.045, 0.045, 0.006, dark, 0, 0.113, -0.012, 36)); for (const [x, c] of [[-0.11, a], [0.11, dark]]) g.add(tube(0.018, 0.018, 0.014, c, x, 0.095, 0.1)); for (const x of [-0.07, 0.07]) g.add(box(0.075, 0.028, 0.008, dark, x, 0.045, 0.133, 0.003)); }],
  hybrid: ['Dock and play', (g, m) => { g.add(box(0.24, 0.13, 0.08, dark, 0, 0.065, 0, 0.014), box(0.38, 0.165, 0.022, m, 0, 0.13, 0.055, 0.01), plane(0.23, 0.13, lit(), 0, 0.132, 0.0672)); for (const [x, y] of [[-0.153, 0.165], [0.153, 0.105]]) { const s = tube(0.015, 0.015, 0.014, dark, x, y, 0.071); s.rotation.x = Math.PI / 2; g.add(s); } }],
  pocket: ['Pocket', (g, m, a) => { const p = new T.Group(); p.position.set(0, 0.135, 0); p.rotation.x = -0.2; p.add(box(0.16, 0.25, 0.032, m, 0, 0, 0, 0.014), box(0.135, 0.105, 0.004, dark, 0, 0.055, 0.016, 0.002), plane(0.112, 0.082, lit(), 0, 0.055, 0.0185)); const s = tube(0.022, 0.022, 0.012, dark, -0.042, -0.045, 0.02); s.rotation.x = Math.PI / 2; p.add(s); for (const [x, y] of [[0.03, -0.055], [0.055, -0.035]]) { const b = tube(0.011, 0.011, 0.01, a, x, y, 0.02); b.rotation.x = Math.PI / 2; p.add(b); } g.add(p, box(0.12, 0.05, 0.12, dark, 0, 0.025, -0.02, 0.008)); }],
  fold: ['Fold-up', (g, m, a) => { const lid = new T.Group(); lid.position.set(0, 0.022, -0.06); lid.rotation.x = -0.32; lid.add(box(0.25, 0.14, 0.018, m, 0, 0.075, 0, 0.008), plane(0.17, 0.1, lit(), 0, 0.078, 0.0098)); g.add(lid, box(0.25, 0.022, 0.14, m, 0, 0.013, 0.01, 0.008)); g.add(box(0.1, 0.003, 0.075, dark, 0, 0.0255, 0.015), tube(0.017, 0.017, 0.008, dark, -0.09, 0.027, 0)); for (const [x, z] of [[0.08, 0], [0.1, 0.018]]) g.add(tube(0.009, 0.009, 0.008, a, x, 0.027, z)); }],
  arcade: ['Mini arcade', (g, m, a) => { g.add(box(0.24, 0.2, 0.22, m, 0, 0.1, 0, 0.008), box(0.24, 0.2, 0.13, m, 0, 0.3, -0.045, 0.008)); const p = box(0.22, 0.012, 0.1, dark, 0, 0.212, 0.055); p.rotation.x = 0.22; const s = plane(0.18, 0.125, lit(), 0, 0.302, 0.0215); g.add(p, s, box(0.24, 0.055, 0.17, a, 0, 0.42, -0.025, 0.006), tube(0.004, 0.004, 0.04, trim, -0.055, 0.235, 0.05, 8), tube(0.012, 0.012, 0.02, mat('#d8101f', 0.4), -0.055, 0.262, 0.05)); for (const x of [0.02, 0.05, 0.08]) g.add(tube(0.01, 0.01, 0.012, a, x, 0.221, 0.055)); }],
  pc: ['Gaming PC', (g, m, a) => { g.add(box(0.2, 0.4, 0.3, m, 0, 0.21, -0.02, 0.012), box(0.17, 0.36, 0.006, dark, 0, 0.21, 0.131)); for (const y of [0.1, 0.21, 0.32]) { const r = new T.Mesh(new T.TorusGeometry(0.042, 0.006, 10, 36), a); r.position.set(0, y, 0.136); g.add(r); for (let i = 0; i < 3; i++) { const b = box(0.066, 0.012, 0.003, mat('#2b303b'), 0, y, 0.1345); b.rotation.z = (i * Math.PI) / 3; g.add(b); } } }],
  pad: ['Controller', (g, m, a) => { const p = new T.Group(); p.position.set(0, 0.17, 0.02); p.rotation.x = 0.95; p.add(box(0.17, 0.045, 0.095, m, 0, 0, 0, 0.02)); for (const s of [-1, 1]) { const h = new T.Mesh(new T.SphereGeometry(0.036, 20, 16), m); h.scale.set(0.95, 0.75, 1.9); h.position.set(s * 0.082, -0.006, 0.035); h.rotation.y = s * 0.3; h.castShadow = true; p.add(h, tube(0.014, 0.012, 0.018, dark, s * 0.036, 0.028, 0.024)); } p.add(tube(0.017, 0.017, 0.006, dark, -0.062, 0.024, -0.014)); for (const [x, z] of [[0, 0.012], [0, -0.012], [0.012, 0], [-0.012, 0]]) p.add(tube(0.0055, 0.0055, 0.006, a, 0.062 + x, 0.025, -0.014 + z)); g.add(p, box(0.05, 0.13, 0.02, dark, 0, 0.075, -0.02, 0.006), box(0.14, 0.018, 0.12, dark, 0, 0.009, 0, 0.006)); }],
};
KINDS.photo = ['Photo of mine', null];
/* 3D models made by other people, listed with their credits in models/models.json. Your own go in models/mine, with a list beside them. */
let models = []; const loaded = new Map(), modelOf = id => models.find(m => m.id === id), AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], '-x': [-1, 0, 0], '-z': [0, 0, -1] };
/** A model turned to face the room, centred, and one unit high with its feet on the floor. */
function loadModel(id) {
  if (!loaded.has(id)) loaded.set(id, new T.GLTFLoader().loadAsync(`/models/${modelOf(id).mine ? 'mine/' : ''}${id}.glb`).then(({ scene: s }) => {
    const m = modelOf(id), turned = new T.Group(), out = new T.Group(); turned.add(s); turned.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(...m.axes.map(a => new T.Vector3(...AXIS[a])))).invert(); out.add(turned); out.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(out), c = b.getCenter(new T.Vector3()), d = b.getSize(new T.Vector3()); turned.position.set(-c.x, -b.min.y, -c.z); const whole = new T.Group(); whole.add(out); out.scale.setScalar(1 / d.y); whole.userData.wide = d.x / d.y;
    whole.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; for (const x of [o.material].flat()) { x.metalness = Math.min(x.metalness ?? 0, 0.35); x.userData.shared = true; if (m.for === 'wall') { x.emissive = x.color.clone(); x.emissiveIntensity = 0.45; } } }); return whole;
  }).catch(e => { console.error(id, e); loaded.delete(id); return null; }));
  return loaded.get(id);
}
const copyOf = m => { const c = m.clone(true); c.traverse(o => { if (o.isMesh) o.geometry = o.geometry.clone(); }); return c; };
/** The first time models are here, put them on the shelves: in place of the stand-in with the same name, or on an empty spot. */
function moveIn() {
  if (room.movedIn || !models.length) return; const stand = { ps5: 'PlayStation', 'xbox-series-x': 'Xbox', 'switch-2': 'Nintendo Switch' };
  for (const m of models.filter(m => m.for === 'console')) { const old = Object.entries(room.consoles).find(([, c]) => c.name === stand[m.id] && !c.kind.startsWith('model-') && c.kind !== 'photo'), at = old ? old[0] : CONSOLE_AT.findIndex((_, i) => !room.consoles[i]); if (at >= 0) room.consoles[at] = { kind: `model-${m.id}`, color: PAINT[0], name: m.name }; }
  room.movedIn = true; keep();
}
const PAINT = ['#23262f', '#e9e9e4', '#8b90a0', '#1f56d8', '#d8101f', '#107c10', '#ffd21f', '#7a4bd0', '#e96a2c', '#17a7a0'];
const bright = c => ({ '#23262f': '#7ea2ff', '#e9e9e4': '#5b8cff', '#8b90a0': '#ffd21f' }[c] ?? '#fff');
const CONSOLE_AT = [...[1.8, 1.3, 0.8].flatMap(y => [1.74, 2.35, 2.96].map(x => [x, y + 0.018, -D2 + 0.18])), ...[-0.89, 0, 0.89].map(x => [x, 0.45, -D2 + 0.27])];
const POSTER_AT = [[-2.72, 1.72, -D2, 0, 0.9, 1.35], [-W2, 1.68, 2.08, Math.PI / 2, 1.55, 1.2], [W2, 1.68, 2.08, -Math.PI / 2, 1.55, 1.2], [2.35, 1.72, D2, Math.PI, 1.6, 1.2], [0, 1.72, D2, Math.PI, 1.6, 1.2], [-2.35, 1.72, D2, Math.PI, 1.6, 1.2]];
const CUTOUT_AT = [[-1.78, -2.72, 0.12], [-3.05, 1.35, 1.25], [3.05, 1.35, -1.25]];
const SPOT_NAME = { consoles: i => (i < 9 ? `${['Top', 'Middle', 'Bottom'][Math.floor(i / 3)]} shelf ${(i % 3) + 1}` : `Under the TV ${i - 8}`), posters: i => ['By the TV', 'Left wall', 'Right wall', 'Behind you, left', 'Behind you, middle', 'Behind you, right'][i], cutouts: i => ['By the TV', 'Left side', 'Right side'][i] };
const decor = { consoles: new T.Group(), posters: new T.Group(), cutouts: new T.Group() }, marks = new T.Group(); scene.add(decor.consoles, decor.posters, decor.cutouts, marks);

const run = { consoles: 0, posters: 0, cutouts: 0 };
async function drawConsoles() {
  const mine = ++run.consoles, photos = {}; await Promise.all(Object.entries(room.consoles).map(async ([i, c]) => { if (c.kind === 'photo' && c.pic) photos[i] = await loadImage(`/api/cave/picture/${21 + +i}?v=${c.pic}`); }));
  const real = {}; await Promise.all(Object.entries(room.consoles).map(async ([i, c]) => { if (c.kind.startsWith('model-') && KINDS[c.kind]) real[i] = await loadModel(c.kind.slice(6)); }));
  if (mine !== run.consoles) return; clear(decor.consoles);
  for (const [i, c] of Object.entries(room.consoles)) {
    const at = CONSOLE_AT[i], kind = KINDS[c.kind]; if (!at || !kind) continue; const g = new T.Group(); g.position.set(...at);
    if (kind[1]) { kind[1](g, mat(c.color, 0.42), glow(bright(c.color), 1.3)); if (/arcade|pc/.test(c.kind)) g.scale.setScalar(0.88); }
    else if (real[i]) { const m = modelOf(c.kind.slice(6)), k = Math.min(m.high, 0.5 / real[i].userData.wide), it = copyOf(real[i]); it.scale.setScalar(k); it.rotation.set(-m.lean, m.turn, 0); it.position.set(0, m.lean ? 0.014 : 0, m.lean ? 0.03 : 0); g.add(it); if (m.lean) g.add(box(0.14, 0.014, 0.12, dark, 0, 0.007, 0, 0.004), box(0.1, m.high * 0.55, 0.012, dark, 0, m.high * 0.28, -0.035)); }
    else if (photos[i]) { const map = cutoutArt(photos[i]), k = map.image.width / map.image.height, h = Math.min(0.36, 0.52 / k); const m = new T.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.6, side: T.DoubleSide }), p = plane(h * k, h, m, 0, h / 2, 0.02); p.castShadow = true; g.add(p, box(0.12, 0.012, 0.08, dark, 0, 0.006, 0)); }
    if (c.name) { const n = Math.min(0.5, c.name.length * 0.026 + 0.05), low = i >= 9, tag = plane(n, 0.05, new T.MeshStandardMaterial({ roughness: 0.5, map: paint(Math.round(n * 900), 45, (q, w, h) => { q.fillStyle = '#f3f3f0'; q.fillRect(0, 0, w, h); q.fillStyle = '#15171c'; q.textBaseline = 'middle'; q.textAlign = 'center'; font(q, 29); q.fillText(cut(q, c.name, w - 14), w / 2, h / 2 + 2); }) }), 0, low ? -0.035 : -0.018, low ? 0.232 : 0.183); g.add(tag); }
    g.traverse(o => Object.assign(o.userData, { kind: 'consoles', slot: +i })); decor.consoles.add(g);
  }
  drawNow();
}
const pictureOf = async (it, slot, base) => (it.pic ? loadImage(`/api/cave/picture/${base + slot}?v=${it.pic}`) : loadArt(it.game));
async function drawPosters() {
  const mine = ++run.posters, made = await Promise.all(Object.entries(room.posters).map(async ([i, it]) => {
    const at = POSTER_AT[i], e = find(it.game); if ((+i === 4 && cabinetOn()) || !at || (!it.pic && !e && !it.model)) return null; const [x, y, z, r, mw, mh] = at;
    if (it.model) { const m = modelOf(it.model) && (await loadModel(it.model)); if (!m) return null; const h = Math.min(mh, (mw * 0.92) / m.userData.wide), c = copyOf(m), g = new T.Group(); c.scale.setScalar(h); c.position.set(0, -h / 2, 0.045); g.add(c); g.position.set(x, y, z); g.rotation.y = r; g.traverse(o => Object.assign(o.userData, { kind: 'posters', slot: +i })); return g; }
    const upright = mh > mw, real = !it.pic && upright ? await loadCover(e.id) : null, img = real ?? (await pictureOf(it, +i, 1)); if (it.pic && !img) return null;
    const ratio = it.pic ? img.width / img.height : upright ? 2 / 3 : 616 / 353, w = Math.min(mw, mh * ratio), h = w / ratio, pw = ratio > 1 ? 1024 : Math.round(1024 * ratio), ph = ratio > 1 ? Math.round(1024 / ratio) : 1024;
    const map = paint(pw, ph, g => { if (it.pic) g.drawImage(img, 0, 0, pw, ph); else if (real) fill(g, img, 0, 0, pw, ph); else if (upright) tall(g, img, e, pw, ph); else if (img) fill(g, img, 0, 0, pw, ph); else tall(g, null, e, pw, ph); });
    const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = r; g.add(box(w + 0.07, h + 0.07, 0.03, dark, 0, 0, 0.018), plane(w, h, new T.MeshStandardMaterial({ map, roughness: 0.55, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.22 }), 0, 0, 0.0345)); g.traverse(o => Object.assign(o.userData, { kind: 'posters', slot: +i, game: it.game })); return g;
  }));
  if (mine !== run.posters) return; clear(decor.posters); decor.posters.add(...made.filter(Boolean)); const hung = lookNow().hung ?? [];
  for (const g of decor.posters.children) { const { slot } = g.userData; if (!hung.includes(slot)) continue; const b = new T.Box3().setFromObject(g), top = HIGH - b.max.y - 0.1; for (const x of [b.min.x + 0.08, b.max.x - 0.08]) { const c = new T.Mesh(new T.CylinderGeometry(0.003, 0.003, top, 6), inkMetal), at = g.worldToLocal(new T.Vector3(x, b.max.y + top / 2, (b.min.z + b.max.z) / 2)); c.position.copy(at); c.raycast = () => {}; g.add(c); } }
  shade();
}
/** A picture with a see-through background gets a white die-cut edge. Anything else becomes an upright board. */
function cutoutArt(img, e, real) {
  if (real) return paint(660, 990, (g, w, h) => { g.beginPath(); g.roundRect(0, 0, w, h, 46); g.clip(); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, 36); g.clip(); fill(g, real, 14, 14, w - 28, h - 28); });
  if (!img && !e) return null; if (e) return paint(620, 1000, (g, w, h) => { g.beginPath(); g.roundRect(0, 0, w, h, 46); g.clip(); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, 36); g.clip(); tall(g, img, e, w, h); });
  const s = 960 / Math.max(img.width, img.height), w = Math.round(img.width * s) + 40, h = Math.round(img.height * s) + 40;
  return paint(w, h, g => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'); q.drawImage(img, 20, 20, w - 40, h - 40); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, w, h);
    for (let a = 0; a < 20; a++) g.drawImage(c, Math.cos((a / 10) * Math.PI) * 13, Math.sin((a / 10) * Math.PI) * 13); g.drawImage(img, 20, 20, w - 40, h - 40);
  });
}
async function drawCutouts() {
  const mine = ++run.cutouts, made = await Promise.all(Object.entries(room.cutouts).map(async ([i, it]) => {
    const at = CUTOUT_AT[i], e = it.pic ? null : find(it.game), real = at && e ? await loadCover(e.id) : null, img = at && !real && (it.pic || e) ? await pictureOf(it, +i, 11) : null, map = at && cutoutArt(img, e, real); if (!map) return null;
    const c = map.image, ratio = c.width / c.height, h = Math.min(1.55, 1.05 / ratio), w = h * ratio, g = new T.Group(); g.position.set(at[0], 0, at[1]); g.rotation.y = at[2];
    const face = plane(w, h, new T.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.7, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.15 }), 0, h / 2 + 0.01, 0.008), rear = plane(w, h, new T.MeshStandardMaterial({ map, alphaTest: 0.5, color: '#5a4636', side: T.DoubleSide }), 0, h / 2 + 0.01, -0.006); face.castShadow = true;
    const leg = box(0.08, h * 0.55, 0.012, mat('#8a6f55'), 0, h * 0.27, -h * 0.085 - 0.02); leg.rotation.x = 0.3; g.add(face, rear, leg); g.traverse(o => Object.assign(o.userData, { kind: 'cutouts', slot: +i, game: it.game })); return g;
  }));
  if (mine !== run.cutouts) return; clear(decor.cutouts); decor.cutouts.add(...made.filter(Boolean)); shade();
}

/* ---------- Walking and looking ---------- */
/* You start in the middle of the rug, facing the TV. */
const home = () => ({ x: 0, y: 1.55, z: -0.55, yaw: 0, pitch: -0.03 }), cam = home(), goal = home(); let mode = 'free', near = null, lift = 0, fov = 70;
const nearest = (yaw, to) => to + Math.round((yaw - to) / (2 * Math.PI)) * 2 * Math.PI;
const go = v => { Object.assign(goal, v, { yaw: nearest(cam.yaw, v.yaw ?? goal.yaw) }); if (calm) Object.assign(cam, goal); wake(); };
function toShelf(wall, u, y, out = near?.out ?? 1.0, aim = null) {
  near = { aim, wall, u: clamp(u, -CASE + 0.25, CASE - 0.25), y: clamp(y, 0.42, 2.05), out }; mode = 'shelf'; const p = along(wall, near.u, near.y, SHELF + out); go({ x: p.x, y: p.y, z: p.z, yaw: wall ? -Math.PI / 2 : Math.PI / 2, pitch: 0 }); back();
}
function toRoom() { mode = 'free'; near = null; go(home()); back(); }
const back = () => { const a = $('#top a'); a.textContent = mode === 'free' ? '‹ Library' : '‹ Room'; };
const onShelf = () => { if (!near) return -1; if (near.aim != null) return near.aim; let best = 0; const row = (near.wall * 2 + (near.u > 0 ? 1 : 0)) * ROWS + (ROWS - 1 - clamp(Math.round((near.y - 0.15 - BASE) / PITCH), 0, ROWS - 1)), x = near.u - (near.u > 0 ? CASE / 2 : -CASE / 2) + INNER / 2; plates.forEach((p, i) => { if (p.row < row || (p.row === row && p.x <= x + 0.12)) best = i; }); return best; };
const hop = step => { const i = onShelf(), p = plates[i < 0 ? 0 : (i + step + plates.length) % plates.length]; if (p) toShelf(p.wall, p.u + 0.3, p.y + 0.15, undefined, plates.indexOf(p)); };

const ray = new T.Raycaster(), touch = new T.Vector2();
function look(x, y) {
  touch.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(touch, camera);
  return ray.intersectObjects(held ? [inHand] : [shelf, ...scene.children.filter(o => o !== shelf && o !== inHand && o !== halo && o !== sign)], true).find(h => h.object.visible);
}
function tap(x, y) {
  const h = look(x, y); if (held) { if (h) held.turn += Math.PI; else letGo(); wake(); return; } if (!h) return;
  const { kind, slot, game } = h.object.userData, p = h.point;
  if (editing && kind === editing.tab) return pick(kind, slot);
  if (editing) return;
  if (kind === 'game' || kind === 'case') { const wall = p.x > 0 ? 1 : 0, u = wall ? p.z - MID : MID - p.z; const i = mode !== 'shelf' || near.wall !== wall ? -1 : kind === 'game' ? h.instanceId : close(wall, u, p.y); if (i >= 0) hold(i); else { toShelf(wall, u, p.y); if (!tap.told) { tap.told = true; hint('Swipe along the shelves. Tap a game to pick it up.'); } } }
  else if (kind === 'show') takeDown(h);
  else if (kind === 'tv') { tvAt++; drawTv(); }
  else if (kind === 'floor' && !touchy) { mode = 'free'; near = null; let { x: fx, z: fz } = p; if (SEATS[room.seats?.style] !== SEATS.none && Math.abs(fx) < 1.45 && fz > 0.4 && fz < 1.95) fz = fz < 1.15 ? 0.3 : 2.1; if (room.props !== false && Math.abs(fx) < 0.7 && fz > -0.2 && fz < 0.75) fz = -0.35; go({ x: clamp(fx, -W2 + 0.9, W2 - 0.9), y: 1.6, z: clamp(fz, -D2 + 1.1, D2 - 0.4), pitch: -0.05 }); back(); }
  else if (kind === 'posters' || kind === 'cutouts') { if (mode === 'view') { const i = games.findIndex(e => e.id === game); if (i >= 0) location.href = `/?game=${game}#library`; } else { mode = 'view'; go(viewOf(kind, slot)); back(); } }
  else if (kind === 'consoles') { if (mode === 'view') { const c = room.consoles[slot]; hint([c.name, KINDS[c.kind][0]].filter(Boolean).join(': ')); } else { mode = 'view'; go(viewOf(kind, slot)); back(); } }
}
/** The game nearest a tap that landed on the shelf around it. */
const close = (wall, u, y) => { let best = -1, least = 0.09; spots.forEach((s, i) => { if (!s.on || s.at.wall !== wall || y < s.at.y - 0.06 || y > s.at.y + TALL + 0.06) return; const d = Math.abs(s.at.u - u); if (d < least) { least = d; best = i; } }); return best; };
/** Hide every button for a clean look at the room. You can still walk around and pick up games. */
const bare = on => { document.body.classList.toggle('bare', on); $('#bare').setAttribute('aria-label', on ? 'Show the buttons' : 'Hide the buttons'); $('#bare').setAttribute('aria-pressed', on); };
const viewOf = (kind, i) => {
  if (kind === 'consoles') { const [x, y] = CONSOLE_AT[i]; return { x, y: y + 0.3, z: -D2 + 1.55, yaw: 0, pitch: -0.12 }; }
  if (kind === 'posters') { const [x, y, z, r, w] = POSTER_AT[i], d = w > 1 ? 2.6 : 2; return { x: x + Math.sin(r) * d, y, z: z + Math.cos(r) * d, yaw: r, pitch: 0 }; }
  const [x, z, r] = CUTOUT_AT[i]; return { x: x + Math.sin(r) * 1.9, y: 1.2, z: z + Math.cos(r) * 1.9, yaw: r, pitch: -0.2 };
};
const canvas = $('#room'), fingers = new Map(); let drag = null, pinch = 0;
canvas.addEventListener('pointerdown', ev => { canvas.setPointerCapture(ev.pointerId); fingers.set(ev.pointerId, [ev.clientX, ev.clientY]); drag = fingers.size === 1 ? { x: ev.clientX, y: ev.clientY, at: ev.timeStamp, far: 0, vx: 0, vy: 0, last: ev.timeStamp } : null; pinch = 0; wake(); });
canvas.addEventListener('pointermove', ev => {
  if (!fingers.has(ev.pointerId)) return; const [px, py] = fingers.get(ev.pointerId), dx = ev.clientX - px, dy = ev.clientY - py; fingers.set(ev.pointerId, [ev.clientX, ev.clientY]); wake();
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) step((d - pinch) * 0.008); pinch = d; return; }
  if (!drag) return; drag.far += Math.hypot(dx, dy); const dt = Math.max(1, ev.timeStamp - drag.last); drag.last = ev.timeStamp; drag.vx = drag.vx * 0.6 + (dx / dt) * 0.4; drag.vy = drag.vy * 0.6 + (dy / dt) * 0.4; pull(dx, dy, true);
});
function pull(dx, dy, now) {
  if (held) { held.turn += dx * 0.011; return; }
  if (mode === 'shelf') { const s = (2 * (near.out + 0.02) * Math.tan(T.MathUtils.degToRad(fov / 2))) / innerHeight; toShelf(near.wall, near.u - dx * s, near.y + dy * s); if (now) { cam.x = goal.x; cam.y = goal.y; cam.z = goal.z; } return; }
  goal.yaw += dx * 0.0052; goal.pitch = clamp(goal.pitch + dy * 0.0042, -1, 0.8); if (now) { cam.yaw = goal.yaw; cam.pitch = goal.pitch; }
}
function step(by) { // forward and back
  if (held) return; if (mode === 'shelf') { const out = near.out - by * 0.8; if (out > 1.9) return toRoom(); return toShelf(near.wall, near.u, near.y, clamp(out, 0.55, 1.9)); }
  mode = 'free'; goal.x = clamp(goal.x - Math.sin(goal.yaw) * by, -W2 + 0.8, W2 - 0.8); goal.z = clamp(goal.z - Math.cos(goal.yaw) * by, -D2 + 1, D2 - 0.35); goal.y = 1.6; back(); wake();
}
const lift_ = ev => { const d = drag, quick = d && ev.timeStamp - d.at < 450 && d.far < 9; fingers.delete(ev.pointerId); if (ev.type === 'pointerup' && quick) tap(ev.clientX, ev.clientY); else if (d && ev.type === 'pointerup' && ev.timeStamp - d.last < 60 && !held && !calm) pull(d.vx * 130, d.vy * 130); drag = null; pinch = 0; wake(); };
canvas.addEventListener('pointerup', lift_); canvas.addEventListener('pointercancel', lift_);
canvas.addEventListener('wheel', ev => { ev.preventDefault(); if (mode === 'shelf' && !ev.ctrlKey) pull(-ev.deltaX, -ev.deltaY); else step(-ev.deltaY * 0.002); wake(); }, { passive: false });
/* ---------- Two sticks, for touch screens ---------- */
const touchy = matchMedia('(any-pointer: coarse)').matches, sticks = { walk: { x: 0, y: 0 }, turn: { x: 0, y: 0 } }, pushing = { walk: { x: 0, y: 0 }, turn: { x: 0, y: 0 } };
for (const [name, to] of Object.entries(sticks)) {
  const el = $(`#${name}`), knob = el.firstElementChild, REACH = 40, curve = name === 'walk' ? 1.5 : 1; // looking answers evenly, walking starts gently
  let finger = null;
  const move = ev => { const b = el.getBoundingClientRect(), dx = ev.clientX - b.x - b.width / 2, dy = ev.clientY - b.y - b.height / 2, d = Math.hypot(dx, dy), k = Math.min(1, d / REACH), soft = d ? (Math.max(0, k - 0.12) / 0.88) ** curve / d : 0; to.x = dx * soft; to.y = dy * soft; knob.style.transform = d ? `translate(${(dx / d) * k * REACH}px,${(dy / d) * k * REACH}px)` : ''; wake(); };
  const drop = ev => { if (ev && ev.pointerId !== finger) return; finger = null; to.x = to.y = 0; knob.style.transform = ''; el.classList.remove('on'); wake(); };
  el.addEventListener('pointerdown', ev => { if (finger != null) return; ev.preventDefault(); finger = ev.pointerId; el.setPointerCapture(finger); el.classList.add('on'); document.body.classList.remove('fresh'); move(ev); }); el.addEventListener('pointermove', ev => { if (ev.pointerId === finger) move(ev); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, drop); el.addEventListener('touchstart', ev => ev.preventDefault(), { passive: false }); addEventListener('blur', () => drop());
}
/** Whether you would be standing in something. */
function blocked(x, z) {
  if (z < -D2 + 0.95 || z > D2 - 0.35 || Math.abs(x) > W2 - (z < 1.35 ? 0.68 : 0.35)) return true;
  if (cabinetOn() && Math.abs(x) < 1.7 && z > D2 - 0.62) return true;
  if (SEATS[room.seats?.style] !== SEATS.none && Math.abs(x) < 1.4 && z > 0.5 && z < 1.85) return true;
  return room.props !== false && !!lookNow().table && Math.abs(x) < 0.68 && z > -0.2 && z < 0.7;
}
function walkAbout(dt) {
  if (held || editing) return; let live = false; const k = 1 - Math.exp(-dt * 14);
  for (const n of ['walk', 'turn']) for (const a of ['x', 'y']) { pushing[n][a] += (sticks[n][a] - pushing[n][a]) * (n === 'turn' ? 1 : k); if (Math.abs(pushing[n][a]) < 0.002 && !sticks[n][a]) pushing[n][a] = 0; else live = true; }
  if (!live) return; if (mode !== 'free') { mode = 'free'; near = null; Object.assign(goal, cam); back(); } wake(120); const { walk, turn: look } = pushing, both = (p, v) => { goal[p] += v; cam[p] += v; };
  both('yaw', -look.x * dt * 1.35); const p = clamp(goal.pitch - look.y * dt * 0.95, -1, 0.8); both('pitch', p - goal.pitch); goal.y = 1.6;
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), pace = dt * 2.3, dx = (walk.x * c + walk.y * s) * pace, dz = (walk.y * c - walk.x * s) * pace, inside = blocked(goal.x, goal.z);
  if (inside) { // set down somewhere tight, such as right at a shelf: any step towards the middle of the rug is fine
    const far = (x, z) => Math.hypot(x, z + 0.8); if (far(goal.x + dx, goal.z + dz) < far(goal.x, goal.z)) { both('x', dx); both('z', dz); }
  } else { if (!blocked(goal.x + dx, goal.z)) both('x', dx); if (!blocked(goal.x, goal.z + dz)) both('z', dz); } // slide along whatever is in the way
}
const showSticks = () => { $('#sticks').hidden = !touchy || !!held || !!editing; };
const keys = new Set(); addEventListener('keyup', ev => keys.delete(ev.key.toLowerCase()));
addEventListener('keydown', ev => {
  if (/INPUT/.test(ev.target.tagName)) return; const k = ev.key.toLowerCase(); keys.add(k); wake();
  if (k === 'h' && !editing) bare(!document.body.classList.contains('bare'));
  if (k === 'escape') { if (document.body.classList.contains('bare')) bare(false); else if (held) letGo(); else if (editing) customize(false); else if (mode !== 'free') toRoom(); }
  if (mode === 'shelf' && k === 'arrowright') hop(1); if (mode === 'shelf' && k === 'arrowleft') hop(-1);
});

/* ---------- Every frame, but only while something moves ---------- */
let last = performance.now();
const sight = () => (innerWidth > innerHeight ? 56 : mode === 'free' && !editing ? 90 : 70); // on an upright phone, wide enough from the rug to take in the TV
function size() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = fov = sight(); camera.updateProjectionMatrix(); wake(); }
addEventListener('resize', size);
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!shelf || document.hidden) return;
  if (mode !== 'shelf' && !held && !editing) { const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0); if (f) step(f * dt * 2.4); const r = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0); if (r) { goal.yaw += r * dt * 1.8; wake(); } }
  walkAbout(dt); const k = 1 - Math.exp(-dt * 5.5); let far = 0; for (const p of ['x', 'y', 'z', 'yaw', 'pitch']) { const d = goal[p] - cam[p]; far = Math.max(far, Math.abs(d)); cam[p] += d * k; }
  const want = editing ? (innerWidth < 900 ? 0.23 : 0) : mode === 'shelf' && innerHeight > innerWidth ? 0.05 : 0; lift += (want - lift) * k; if (Math.abs(want - lift) > 0.001) far = 1; if (far > 0.0006) wake(60);
  const zoom = sight() - fov; if (Math.abs(zoom) > 0.02) { fov += Math.abs(zoom) < 0.1 ? zoom : zoom * k; camera.fov = fov; camera.updateProjectionMatrix(); wake(60); }
  if (now > awakeUntil) return;
  camera.position.set(cam.x, cam.y, cam.z); camera.rotation.set(cam.pitch, cam.yaw, 0); if (lift > 0.001) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * lift, innerWidth, innerHeight); else if (camera.view?.enabled) camera.clearViewOffset(); camera.updateMatrixWorld();
  moveGames(now); if (moving) wake(); moveHeld(dt); renderer.render(scene, camera); pace(dt);
}
/** If frames keep coming slowly, draw fewer pixels. */
let slow = 0, sharp = Math.min(devicePixelRatio, 2);
function pace(dt) { if (moving || dt >= 0.05) return; slow = clamp(slow + (dt > 0.03 ? 1 : -1), 0, 60); if (slow < 45 || sharp <= 1) return; slow = 0; sharp = Math.max(1, sharp - 0.35); renderer.setPixelRatio(sharp); size(); }

/* ---------- Customizing ---------- */
let editing = null, saveTimer;
const keep = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => api('cave', 'PUT', room).catch(e => hint(e.message)), 500); };
const REDRAW = { consoles: drawConsoles, posters: drawPosters, cutouts: drawCutouts }, COUNT = { consoles: CONSOLE_AT.length, posters: POSTER_AT.length, cutouts: CUTOUT_AT.length };
const covered = (tab, i) => tab === 'posters' && i === 4 && cabinetOn(); // the 100% cabinet stands there
function drawMarks() { // a plus on every empty spot of the kind being edited
  clear(marks); if (!editing || !REDRAW[editing.tab]) { wake(); return; }
  const tab = editing.tab, map = paint(96, 96, g => { g.fillStyle = '#ffd21f'; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.strokeStyle = '#15171c'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(48, 28); g.lineTo(48, 68); g.moveTo(28, 48); g.lineTo(68, 48); g.stroke(); });
  for (let i = 0; i < COUNT[tab]; i++) if (!room[tab][i] && !covered(tab, i)) { const s = new T.Sprite(new T.SpriteMaterial({ map, toneMapped: false })), at = tab === 'consoles' ? [CONSOLE_AT[i][0], CONSOLE_AT[i][1] + 0.13, CONSOLE_AT[i][2]] : tab === 'posters' ? POSTER_AT[i].slice(0, 3).map((v, n) => (n === 1 ? v : v * 0.98)) : [CUTOUT_AT[i][0], 0.9, CUTOUT_AT[i][1]]; s.position.set(...at); s.scale.setScalar(tab === 'consoles' ? 0.14 : 0.28); Object.assign(s.userData, { kind: tab, slot: i }); marks.add(s); }
  wake();
}
const OVER = { consoles: { x: 2.2, y: 1.45, z: -0.55, yaw: -0.02, pitch: -0.05 }, posters: { x: 0.7, y: 1.6, z: 0.2, yaw: 0.62, pitch: 0 }, cutouts: { x: 0.4, y: 1.5, z: 0.1, yaw: 0.6, pitch: -0.1 }, room: { x: 0.5, y: 1.5, z: 1.1, yaw: 0.75, pitch: -0.05 }, look: { x: 0.35, y: 1.5, z: 2.1, yaw: 0.12, pitch: -0.1 } };
function customize(on) {
  letGo(true); editing = on ? { tab: 'consoles', slot: null } : null; $('#sheet').hidden = !on; $('#dock').hidden = !!on; $('#top').hidden = !!on; showSticks(); if (on) { mode = 'view'; near = null; openTab('consoles'); } else { clear(marks); toRoom(); }
}
const SEE = { seats: { x: 0, y: 1.55, z: -1.5, yaw: Math.PI, pitch: -0.42 }, rug: { x: 0, y: 2.1, z: 0.9, yaw: 0, pitch: -0.95 }, best: { x: 0, y: 1.75, z: -0.75, yaw: Math.PI, pitch: 0.02 }, now: { x: 0, y: 1.05, z: -1.15, yaw: 0, pitch: -0.12 } };
const repanel = () => { const at = $('#panel').scrollTop; panel(); $('#panel').scrollTop = at; };
function openTab(tab) { editing = { tab, slot: null }; go(OVER[tab]); drawMarks(); panel(); }
function pick(tab, slot) { editing = { tab, slot }; go(viewOf(tab, slot)); drawMarks(); panel(); }
const set = (tab, slot, value) => { if (value) room[tab][slot] = value; else delete room[tab][slot]; keep(); REDRAW[tab](); drawMarks(); };
const nameOf = (tab, it) => (tab === 'consoles' ? it.name || KINDS[it.kind][0] : it.model ? modelOf(it.model)?.name ?? 'Sign' : it.pic ? 'Your picture' : find(it.game)?.title ?? 'Gone from your log');
const swatches = (kind, list, now) => `<div class="swatches">${list.map(p => `<button data-${kind}="${p}" aria-label="Colour ${p}" aria-pressed="${p === now}" style="background:${p}"></button>`).join('')}</div>`;
const choices = (kind, list, now) => `<button data-${kind}="" aria-pressed="${!list[now]}">Match the room</button>${Object.entries(list).map(([k, [n]]) => `<button data-${kind}="${k}" aria-pressed="${k === now}">${n}</button>`).join('')}`;
function panel() {
  const { tab, slot } = editing, tabs = { consoles: 'Consoles', posters: 'Posters', cutouts: 'Cutouts', room: 'Room' }; let html;
  if (tab === 'room') html = `<label class="field">Neon sign<input id="sign" maxlength="22" value="${esc(room.sign)}" placeholder="Leave blank for no sign"></label>
    <div class="field">Room<div class="picks">${Object.entries(LOOKS).map(([k, { name }]) => `<button data-theme="${k}" aria-pressed="${k === room.theme}">${name}</button>`).join('')}</div></div><label class="switch">Plants and props<input type="checkbox" id="with-props" ${room.props === false ? '' : 'checked'}></label><div class="field">Bookcases and shelves<div class="picks">${choices('wood', WOODS, room.wood)}</div></div><div class="field">Seats<div class="picks">${choices('seats', SEATS, room.seats?.style)}</div>${!SEATS[room.seats?.style] || room.seats.style === 'none' ? '' : swatches('seat-dye', DYES, room.seats.color ?? DYES[0])}</div>
    <div class="field">Rug<div class="picks">${choices('rug', RUGS, room.rug?.style)}</div>${!RUGS[room.rug?.style] || room.rug.style === 'none' ? '' : swatches('rug-dye', DYES, room.rug.color)}</div><label class="switch">Now playing shelf, under the TV<input type="checkbox" id="with-now" ${room.nowShelf === false ? '' : 'checked'}></label><label class="switch">100% cabinet, on the back wall<input type="checkbox" id="with-best" ${cabinetOn() ? 'checked' : ''}></label>${cabinetOn() && room.posters[4] ? '<p class="soft">Your middle poster on the back wall is behind the cabinet. It comes back when you turn this off.</p>' : ''}<label class="switch">Put the backlog on the shelves too<input type="checkbox" id="with-backlog" ${room.backlog ? 'checked' : ''}></label>${models.length ? `<div class="field">3D model credits<ul class="credits">${models.map(m => `<li><a href="${esc(m.link)}" target="_blank" rel="noopener">${esc(m.title)}</a> by ${esc(m.by)}</li>`).join('')}</ul></div><p class="soft">From Sketchfab, used under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Changed to load faster and fit the room.</p>` : ''}<p class="soft">Room materials, furniture and plants from <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a> (CC0).</p>`;
  else if (slot == null) html = `<p class="soft">${{ consoles: 'Pick a spot to add a console. The designs are made for this room. Name each one after yours.', posters: 'Pick a frame, then a game from your log or a picture of your own.', cutouts: 'Stand-up cutouts. A picture with a see-through background is cut out around its shape.' }[tab]}</p><div class="grid">${Array.from({ length: COUNT[tab] }, (_, i) => { const it = room[tab][i]; return covered(tab, i) ? '' : `<button class="slot ${it ? '' : 'empty'}" data-slot="${i}">${it ? esc(nameOf(tab, it)) : '+ Add'}<small>${SPOT_NAME[tab](i)}</small></button>`; }).join('')}</div>`;
  else if (tab === 'consoles') {
    const c = room.consoles[slot]; html = `<button class="back" data-do="spots">‹ All spots</button>${models.some(m => m.for === 'console') ? `<div class="field">Real consoles<div class="picks">${models.filter(m => m.for === 'console').map(m => `<button data-kind="model-${m.id}" aria-pressed="${c?.kind === `model-${m.id}`}">${esc(m.name)}</button>`).join('')}</div></div>` : ''}<div class="field">Room designs<div class="picks">${Object.entries(KINDS).filter(([k]) => !k.startsWith('model-')).map(([k, [n]]) => `<button data-kind="${k}" aria-pressed="${c?.kind === k}">${n}</button>`).join('')}</div></div>
      ${c?.kind === 'photo' ? `<label class="btn main">${c.pic ? 'Choose another photo' : 'Choose a photo'}<input type="file" id="file" accept="image/*" hidden></label><p class="soft">On iPhone, press and hold the console in the photo to lift it off the background, save that, and it’s cut out around its shape here.</p>` : c && !c.kind.startsWith('model-') ? `<div class="field">Colour<div class="swatches">${PAINT.map(p => `<button data-paint="${p}" aria-label="Colour ${p}" aria-pressed="${p === c.color}" style="background:${p}"></button>`).join('')}</div></div>` : ''}${c ? `<label class="field">Name plate<input id="plate" maxlength="24" value="${esc(c.name)}" placeholder="What’s it called?"></label><button class="btn" data-do="remove">Remove</button>` : ''}`;
  } else html = `<button class="back" data-do="spots">‹ All spots</button><div class="row" style="margin:0"><label class="btn main">Use my own picture<input type="file" id="file" accept="image/*" hidden></label>${room[tab][slot] ? '<button class="btn" data-do="remove">Remove</button>' : ''}</div>
    ${tab === 'posters' && models.some(m => m.for === 'wall') ? `<div class="field">Or a wall sign<div class="picks">${models.filter(m => m.for === 'wall').map(m => `<button data-sign="${m.id}" aria-pressed="${room[tab][slot]?.model === m.id}">${esc(m.name)}</button>`).join('')}</div></div>` : ''}<label class="field">Or a game<input id="find" type="search" placeholder="Search your log" autocomplete="off"></label><div class="found" id="found">${finds('')}</div>`;
  $('#sheet').innerHTML = `<div class="head"><h2>${slot == null ? 'Customize' : esc(SPOT_NAME[tab](slot))}</h2><button class="btn main" data-do="done">Done</button></div>${slot == null ? `<div id="tabs" role="tablist">${Object.entries(tabs).map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${n}</button>`).join('')}</div>` : ''}<div id="panel">${html}</div>`;
}
const finds = q => { const list = games.filter(e => e.art_url && e.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byTitle(a, b)).slice(0, 25); return list.map(e => `<button data-game="${e.id}">${esc(e.title)} <small>${e.rating != null ? `${e.rating}/10` : ''}</small></button>`).join('') || '<p class="soft">No games match.</p>'; };
/** The part of a picture that isn't see-through, so a cutout stands on its own feet. */
function trimmed(img) {
  const k = Math.min(1, 200 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data; let l = w, t = h, r = -1, b = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  return r < 0 ? [0, 0, img.width, img.height] : [l / k, t / k, Math.min(img.width - l / k, (r - l + 1) / k), Math.min(img.height - t / k, (b - t + 1) / k)];
}
/** Shrink a picture until it fits in the database. Keeps see-through backgrounds. */
async function upload(file) {
  const { tab, slot } = editing, src = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => done(''); r.readAsDataURL(file); }), img = src && (await loadImage(src)); if (!img) return hint('That picture couldn’t be opened. Try a JPEG or PNG.');
  hint('Adding your picture…');
  const [sx, sy, sw, sh] = trimmed(img);
  for (let long = 1024; long >= 256; long *= 0.8) {
    const s = Math.min(1, long / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s)); const g = c.getContext('2d'); g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data; let clear_ = false; for (let i = 3; i < px.length; i += 160) if (px[i] < 200) { clear_ = true; break; }
    const data = clear_ ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86); if (data.length > 1300000) continue;
    try { await api(`cave/picture/${{ posters: 1, cutouts: 11, consoles: 21 }[tab] + slot}`, 'PUT', { data }); set(tab, slot, { ...(tab === 'consoles' ? room.consoles[slot] : {}), pic: Date.now() }); if (editing?.slot === slot) panel(); hint('Done'); } catch (e) { hint(e.message); } return;
  }
  hint('That picture is too big.');
}

document.addEventListener('click', ev => {
  const a = ev.target.closest('#top a'); if (a && mode !== 'free') { ev.preventDefault(); toRoom(); return; }
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'bare') bare(!document.body.classList.contains('bare')); else if (b.id === 'customize') customize(true);
  else if (d.sort) { if (d.sort === room.sort) return; letGo(true); room.sort = d.sort; keep(); sorts(); fillShelves(); if (mode === 'shelf') setTimeout(() => plates[0] && mode === 'shelf' && toShelf(plates[0].wall, plates[0].u + 0.3, plates[0].y + 0.15, undefined, 0), 500); }
  else if (d.do === 'back') letGo(); else if (d.do === 'flip') { held.turn += Math.PI; wake(900); } else if (d.do === 'done') customize(false); else if (d.do === 'spots') openTab(editing.tab);
  else if (d.do === 'remove') { set(editing.tab, editing.slot, null); openTab(editing.tab); }
  else if (d.tab) openTab(d.tab); else if (d.slot) pick(editing.tab, +d.slot);
  else if (d.sign) { set('posters', editing.slot, { model: d.sign }); panel(); }
  else if (d.kind) { const c = room.consoles[editing.slot]; const named = !c?.name || models.some(m => m.name === c.name); set('consoles', editing.slot, { color: PAINT[0], name: '', ...c, kind: d.kind, ...(named ? { name: modelOf(d.kind.slice(6))?.name ?? '' } : {}) }); if (c && ![c.kind, d.kind].some(k => k === 'photo' || k.startsWith('model-'))) for (const o of b.parentNode.children) o.setAttribute('aria-pressed', o === b); else panel(); }
  else if (d.paint) { set('consoles', editing.slot, { ...room.consoles[editing.slot], color: d.paint }); for (const o of b.parentNode.children) o.setAttribute('aria-pressed', o === b); }
  else if (d.game) { set(editing.tab, editing.slot, { game: +d.game }); hint(`${find(+d.game).title} is up`); }
  else if ('seats' in d || d.seatDye) { room.seats = d.seats === '' ? null : { style: 'couch', color: DYES[0], ...room.seats, ...(d.seats ? { style: d.seats } : { color: d.seatDye }) }; keep(); drawSeats(); go(SEE.seats); repanel(); }
  else if ('rug' in d || d.rugDye) { room.rug = d.rug === '' ? null : { style: 'rings', color: null, ...room.rug, ...(d.rug ? { style: d.rug } : { color: d.rugDye }) }; keep(); drawRug(); go(SEE.rug); repanel(); }
  else if ('wood' in d) { go(OVER.room); room.wood = d.wood || null; keep(); drawWood(); repanel(); }
  else if (d.theme) { if (d.theme === room.theme) return; Object.assign(room, { theme: d.theme, seats: null, rug: null, wood: null }); keep(); go(OVER.look); drawTheme(); repanel(); } // a look arrives whole; change its parts after
});
document.addEventListener('input', ev => {
  const t = ev.target; if (t.id === 'find') $('#found').innerHTML = finds(t.value); else if (t.id === 'sign') { room.sign = t.value; keep(); drawSign(); }
  else if (t.id === 'plate') { room.consoles[editing.slot].name = t.value; keep(); drawConsoles(); } else if (t.id === 'with-now') { room.nowShelf = t.checked; keep(); go(SEE.now); drawNow(); } else if (t.id === 'with-best') { room.cabinet = t.checked; keep(); go(SEE.best); drawBest(); drawPosters(); repanel(); } else if (t.id === 'with-props') { room.props = t.checked; keep(); drawProps(); } else if (t.id === 'with-backlog') { room.backlog = t.checked; keep(); fillShelves(); } else if (t.id === 'file' && t.files[0]) upload(t.files[0]);
});
const sorts = () => { $('#sorts').innerHTML = Object.entries(SORTS).map(([k, [n]]) => `<button data-sort="${k}" aria-pressed="${k === room.sort}">${n}</button>`).join(''); };

/* ---------- Open the door ---------- */
function starter() {
  const best = games.filter(e => e.art_url && e.status !== 'backlog').sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.hours ?? 0) - (a.hours ?? 0)), used = {}, seen = p => games.some(e => e.platform === p);
  const posters = Object.fromEntries(best.slice(1, 5).map((e, i) => [i, { game: e.id }])), cutouts = best[0] ? { 0: { game: best[0].id } } : {};
  [['Xbox', 'tower', '#23262f'], ['PlayStation', 'deck', '#e9e9e4'], ['Nintendo Switch', 'hybrid', '#8b90a0'], ['PC', 'pc', '#23262f']].filter(([p]) => seen(p)).forEach(([name, kind, color], i) => { used[[4, 0, 2, 8][i]] = { kind, color, name }; });
  return { sort: 'console', backlog: false, theme: 'starlight', sign: 'GAME LOG', consoles: used, posters, cutouts };
}
const fits = r => r && SORTS[r.sort] && (LOOKS[r.theme] || RENAMED[r.theme]) && typeof r.sign === 'string' && r.consoles && r.posters && r.cutouts;
(async () => {
  try {
    const [log, cave, list] = await Promise.all([gameLogCopy.load().catch(e => { if (e.status === 401) location.href = '/'; if (e.kept) return e.kept; throw e; }), api('cave'), Promise.all(['', 'mine/'].map(d => fetch(`/models/${d}models.json`).then(r => (r.ok ? r.json() : [])).then(l => l.map(m => ({ ...m, mine: !!d }))).catch(() => []))).then(([shared, mine]) => [...shared.filter(m => !mine.some(o => o.id === m.id)), ...mine]), document.fonts?.load('800 40px Archivo').catch(() => {})]);
    games = log.entries; patches = cave.spines ?? {}; const first = starter(); room = fits(cave.room) ? cave.room : first; if (RENAMED[room.theme]) { Object.assign(room, { theme: RENAMED[room.theme], seats: null, rug: null, wood: null }); keep(); } models = list; for (const m of models) if (m.for === 'console') KINDS[`model-${m.id}`] = [m.name, null]; moveIn(); size(); sorts(); buildGames(); fillShelves(true); drawConsoles(); drawTv(); drawCutouts(); drawBest(); drawTheme(); await Promise.race([fetchScans(lookNow().needs), new Promise(d => setTimeout(d, 6000))]);
    $('#dock').hidden = false; showSticks(); document.body.classList.add('fresh'); setTimeout(() => document.body.classList.remove('fresh'), 5000); $('#wait').classList.add('off'); if (!calm) { cam.yaw = 1.5; } last = performance.now(); requestAnimationFrame(frame); setTimeout(dyeSpines, 2500); setTimeout(() => hint(touchy ? 'Left stick walks, right stick looks. Tap a bookcase to walk up to it.' : 'Drag to look around. Tap a bookcase to walk up to it.'), 900);
  } catch (e) { console.error(e); $('#wait').textContent = e.message || 'The room couldn’t open.'; }
})();
window.cave = { hop, bests: () => bestOnes().length, layout, go: v => { mode = 'view'; near = null; go(v); }, at: () => ({ ...cam, mode }), weight: () => ({ ...renderer.info.render, tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries }), themes: () => Object.keys(LOOKS).filter(k => k !== room.theme).concat(room.theme), warm: () => Promise.all(Object.values(LOOKS).map(l => fetchScans(l.needs))), theme: k => { Object.assign(room, { theme: k, seats: null, rug: null, wood: null }); drawTheme(); }, see: k => { letGo(true); mode = 'view'; near = null; go({ start: home(), best: SEE.best, now: SEE.now, look: OVER.look, left: { x: 1.6, y: 1.5, z: 1.4, yaw: 0.85, pitch: -0.04 }, right: { x: -1.6, y: 1.5, z: 1.4, yaw: -0.85, pitch: -0.04 }, back: { x: 0, y: 1.55, z: -1.9, yaw: Math.PI, pitch: -0.1 }, seat: { x: 0.6, y: 1.35, z: -0.9, yaw: Math.PI + 0.2, pitch: -0.3 }, tv: { x: 0.3, y: 1.2, z: -1.2, yaw: 0.1, pitch: -0.15 } }[k]); }, tour: k => { letGo(true); mode = 'view'; near = null; go(OVER[k]); }, sort: () => { room.sort = room.sort === 'rating' ? 'completion' : 'rating'; sorts(); fillShelves(); }, wide: () => { mode = 'view'; near = null; go({ x: 0.9, y: 1.45, z: -0.7, yaw: Math.PI / 2, pitch: -0.06 }); }, hold: id => { const i = games.findIndex(e => e.id === id), p = spots[i]?.at; if (p) { toShelf(p.wall, p.u, p.y + 0.15); setTimeout(() => hold(i), 700); } } }; // for the reel
addEventListener('pageshow', ev => { if (ev.persisted) location.reload(); }); // back from the log: show any changes
