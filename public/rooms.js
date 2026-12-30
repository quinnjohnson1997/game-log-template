// The looks for the game cave. The layout never changes: a look sets the surfaces, lights, ceiling, views and props around it.
// Materials and models are from Poly Haven (polyhaven.com), public domain (CC0), made smaller for the web.
import * as T from './vendor/three.js';

export const W2 = 3.7, D2 = 3.2, HIGH = 2.95; // half the room's width and depth, and its height
export const shared = m => { m.userData.shared = true; return m; };
export const mat = (color, roughness = 0.75, more = {}) => new T.MeshStandardMaterial({ color, roughness, ...more });
export const glow = (color, strength = 1.6) => new T.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: strength });
export const box = (w, h, d, m, x = 0, y = 0, z = 0, r = 0) => { const b = new T.Mesh(r ? new T.RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; };
export const tube = (r1, r2, h, m, x = 0, y = 0, z = 0, n = 28) => { const c = new T.Mesh(new T.CylinderGeometry(r1, r2, h, n), m); c.position.set(x, y, z); c.castShadow = c.receiveShadow = true; return c; };
export const plane = (w, h, m, x = 0, y = 0, z = 0) => { const p = new T.Mesh(new T.PlaneGeometry(w, h), m); p.position.set(x, y, z); return p; };

/** An LED strip: always its own colour, whatever the light around it. */
const lit = color => new T.MeshBasicMaterial({ color, toneMapped: false });

/* ---------- Scanned materials ---------- */
const files = new Map(), loading = new Map(), pictures = new T.TextureLoader();
const SCAN = { slate: [2.6, 'nr'], plaster: [2.4, 'n'], herringbone: [1.7, 'nr'], planks: [2.3, 'nr'], boards: [2.1, 'nr'], veneer: [1.1, 'n'], leather: [0.7, 'nr'], teddy: [0.42, 'n'], velvet: [0.6, 'n'], weave: [0.62, 'n'], cord: [0.3, 'n'] }; // metres one picture covers, and the maps it has besides colour
const picture = (name, colour) => {
  if (!loading.has(name)) loading.set(name, pictures.loadAsync(`/rooms/${name}.webp`).then(t => { if (colour) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; files.set(name, t); }).catch(() => { loading.delete(name); })); // a missing one leaves plain colour
  return loading.get(name);
};
export const fetchScans = names => Promise.all(names.flatMap(n => (SCAN[n] ? [picture(n, true), ...[...SCAN[n][1]].map(k => picture(`${n}-${k}`))] : [picture(n, true)])));
const made = new Map();
/** A material from a scan, tinted. The same one is handed out each time. */
export function scan(name, color = '#fff', { rough = 1, bump = 1, ...more } = {}) {
  const key = JSON.stringify([name, color, rough, bump, more, files.has(name)]); if (made.has(key)) return made.get(key);
  const m = shared(new T.MeshStandardMaterial({ color, roughness: rough, map: files.get(name) ?? null, normalMap: files.get(`${name}-n`) ?? null, roughnessMap: files.get(`${name}-r`) ?? null, ...more })); m.normalScale.set(bump, bump); m.userData.size = SCAN[name]?.[0] ?? 1; made.set(key, m); return m;
}
/** Lay a scan on at its real size, with wood grain running along the longer side. */
export function lay(mesh, size = mesh.material.userData.size ?? 1) {
  const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; if (!uv) return mesh; const ox = Math.random(), oy = Math.random(); g.computeBoundingBox(); const d = g.boundingBox.getSize(new T.Vector3()), tri = g.index ? 1 : 3;
  for (let i = 0; i < p.count; i += tri) {
    let a = 0, b = 0, c = 0; for (let k = 0; k < tri; k++) { a += n.getX(i + k); b += n.getY(i + k); c += n.getZ(i + k); } [a, b, c] = [a, b, c].map(Math.abs);
    for (let k = 0; k < tri; k++) { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k); let [u, v, wide, tall] = a >= b && a >= c ? [z, y, d.z, d.y] : b >= c ? [x, z, d.x, d.z] : [x, y, d.x, d.y]; if (wide > tall) [u, v] = [v, u]; uv.setXY(i + k, u / size + ox, v / size + oy); }
  }
  uv.needsUpdate = true; return mesh;
}
const sheet = (w, h, m, x, y, z, size = m.userData.size ?? 1) => { const p = plane(w, h, m, x, y, z), uv = p.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / size, (uv.getY(i) * h) / size); p.receiveShadow = true; return p; };

/* ---------- Fakes that are cheap to draw: soft light on walls, soft shade under furniture ---------- */
const shadeOf = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
const fade = shadeOf(4, 128, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); for (let i = 0; i <= 10; i++) s.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 2.4})`); g.fillStyle = s; g.fillRect(0, 0, w, h); });
const puff = shadeOf(128, 128, (g, w) => { const s = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2); for (let i = 0; i <= 10; i++) s.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 1.8})`); g.fillStyle = s; g.fillRect(0, 0, w, w); });
/** Light spilling away from a strip. It fades downwards, or upwards with up. */
const spill = (w, h, color, strength, x, y, z, up) => { const p = plane(w, h, new T.MeshBasicMaterial({ map: fade, color, transparent: true, opacity: strength, blending: T.AdditiveBlending, depthWrite: false }), x, y, z); if (up) p.rotation.z = Math.PI; return p; };
const bloom = (w, h, color, strength, x, y, z) => plane(w, h, new T.MeshBasicMaterial({ map: puff, color, transparent: true, opacity: strength, blending: T.AdditiveBlending, depthWrite: false }), x, y, z);
const under = (w, d, x, z, a = 0.6, y = 0.02) => { const p = plane(w, d, new T.MeshBasicMaterial({ map: puff, color: '#000', transparent: true, opacity: a, depthWrite: false }), x, y, z); p.rotation.x = -Math.PI / 2; p.renderOrder = 1; return p; };
/** A lit line through points on a wall. */
const line = (points, m, r = 0.012) => { const g = new T.Group(); for (let i = 1; i < points.length; i++) { const a = new T.Vector3(...points[i - 1]), b = new T.Vector3(...points[i]), l = a.distanceTo(b), s = new T.Mesh(new T.BoxGeometry(r * 2, l + r * 2, r * 2), m); s.position.lerpVectors(a, b, 0.5); s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(s); } return g; };

/* ---------- Props ---------- */
const props = new Map();
export function loadProp(name) {
  if (!props.has(name)) props.set(name, new T.GLTFLoader().loadAsync(`/rooms/${name}.glb`).then(({ scene: s }) => { s.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; for (const m of [o.material].flat()) shared(m); } }); const b = new T.Box3().setFromObject(s), c = b.getCenter(new T.Vector3()), g = new T.Group(); s.position.set(s.position.x - c.x, s.position.y - b.min.y, s.position.z - c.z); g.add(s); g.userData.high = b.max.y - b.min.y; return g; }).catch(e => { console.error(name, e); props.delete(name); return null; }));
  return props.get(name);
}
/** A copy of a prop, so many metres high, standing on y. Give it a colour to repaint it. */
async function prop(name, high, x, y, z, turn = 0, paint) {
  const p = await loadProp(name); if (!p) return null; const g = p.clone(true); g.traverse(o => { if (!o.isMesh) return; o.geometry = o.geometry.clone(); if (paint) { o.material = o.material.clone(); o.material.userData = {}; o.material.color.set(paint.color ?? '#fff'); o.material.map = paint.keep ? o.material.map : null; if (paint.rough != null) { o.material.roughnessMap = null; o.material.roughness = paint.rough; } if (paint.metal != null) { o.material.metalnessMap = null; o.material.metalness = paint.metal; } shared(o.material); } });
  g.scale.setScalar(high / p.userData.high); g.position.set(x, y, z); g.rotation.y = turn; return g;
}
const books = (x, y, z, list, turn = 0) => { const g = new T.Group(); let at = 0; for (const [t, h, c] of list) { g.add(box(t, h, 0.15, mat(c, 0.8), at + t / 2, h / 2, 0, 0.003)); at += t + 0.002; } g.position.set(x, y, z); g.rotation.y = turn; return g; };
const stack = (x, y, z, list) => { const g = new T.Group(); let up = 0; list.forEach(([w, t, c], i) => { const b = box(w, t, w * 0.72, mat(c, 0.8), 0, up + t / 2, 0, 0.003); b.rotation.y = i * 0.16 - 0.1; g.add(b); up += t; }); g.position.set(x, y, z); g.userData.top = up; return g; };
const mug = (x, y, z, c) => { const g = new T.Group(), h = new T.Mesh(new T.TorusGeometry(0.024, 0.006, 8, 20), mat(c, 0.5)); h.position.set(0.045, 0.045, 0); g.add(tube(0.04, 0.036, 0.09, mat(c, 0.5), 0, 0.045, 0), tube(0.034, 0.034, 0.002, mat('#2a1810', 0.3), 0, 0.0905, 0), h); g.position.set(x, y, z); return g; };
const lathe = (points, m, n = 40) => { const l = new T.Mesh(new T.LatheGeometry(points.map(p => new T.Vector2(...p)), n), m); l.castShadow = true; return l; };
const mushroom = (x, y, z, k = 1) => { const g = new T.Group(), cap = new T.MeshStandardMaterial({ color: '#ff7a24', emissive: '#ff5200', emissiveIntensity: 0.85, roughness: 0.35, side: T.DoubleSide }), stem = new T.MeshStandardMaterial({ color: '#ffe0b8', emissive: '#ff9a3c', emissiveIntensity: 0.7, roughness: 0.4 }); g.add(lathe([[0, 0.25], [0.05, 0.245], [0.1, 0.22], [0.13, 0.18], [0.135, 0.155], [0.12, 0.15], [0.04, 0.16]], cap), lathe([[0.075, 0], [0.07, 0.015], [0.035, 0.05], [0.028, 0.11], [0.04, 0.17]], stem)); g.scale.setScalar(k); g.position.set(x, y, z); g.traverse(o => { o.castShadow = false; }); return g; };
const globe = (x, y, z, r, color = '#fff2d8') => { const g = new T.Group(), s = new T.Mesh(new T.SphereGeometry(r, 32, 24), glow(color, 1.25)); s.position.y = r + 0.03; g.add(s, tube(r * 0.42, r * 0.46, 0.04, mat('#b98a5a', 0.5), 0, 0.02, 0)); g.position.set(x, y, z); return g; };
const lampAt = [-1.75, 1.25];
const floorLamp = (metal, shade, light) => { const [x, z] = lampAt, g = new T.Group(), s = new T.Mesh(new T.CylinderGeometry(0.13, 0.21, 0.27, 28, 1, true), new T.MeshStandardMaterial({ color: shade, emissive: light, emissiveIntensity: 0.9, side: T.DoubleSide })); s.position.set(x, 1.45, z); g.add(tube(0.16, 0.17, 0.03, metal, x, 0.015, z), tube(0.014, 0.014, 1.35, metal, x, 0.7, z, 10), s, under(0.6, 0.6, x, z)); return g; };

/* ---------- Vines: every leaf in one draw, every stem in another ---------- */
const V = (x, y, z) => new T.Vector3(x, y, z);
let leafArt; const leaf = () => (leafArt ??= shadeOf(64, 64, (g, w) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, w); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 64); g.lineTo(32, 4); g.stroke(); g.lineWidth = 1.4; for (let y = 56; y > 12; y -= 10) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(32, y); g.quadraticCurveTo(32 + s * 16, y - 4, 32 + s * 27, y - 17); g.stroke(); } }));
/** paths: [points, which way the leaves face, leaf size, leaves per metre]. The same every time, so a room looks like itself. */
function vines(paths) {
  let seed = 41; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, j = k => (r() - 0.5) * 2 * k, leaves = [], stems = [], X = V(), Y = V(), Z = V(), M = () => new T.Matrix4(), side = V();
  for (const [pts, out, size = 0.085, thick = 46] of paths) {
    const curve = new T.CatmullRomCurve3(pts); let long = 0; for (let i = 1; i < pts.length; i++) long += pts[i].distanceTo(pts[i - 1]); const n = Math.ceil(long / 0.05), at = Array.from({ length: n + 1 }, (_, i) => curve.getPoint(i / n));
    for (let i = 0; i < n; i++) { Y.subVectors(at[i + 1], at[i]); const l = Y.length(); Y.normalize(); stems.push(M().compose(at[i].clone().lerp(at[i + 1], 0.5), new T.Quaternion().setFromUnitVectors(V(0, 1, 0), Y), V(1, l * 1.1, 1).multiply(V(1 - (i / n) * 0.55, 1, 1 - (i / n) * 0.55)))); }
    for (let i = 0, count = Math.round(long * thick); i < count; i++) {
      const t = (i + r()) / count, p = curve.getPoint(t); Y.subVectors(curve.getPoint(Math.min(1, t + 0.01)), curve.getPoint(Math.max(0, t - 0.01))).normalize(); side.crossVectors(Y, out).normalize();
      Y.multiplyScalar(0.35).addScaledVector(side, (i % 2 ? 1 : -1) * (0.55 + r() * 0.5)).addScaledVector(out, 0.22 + r() * 0.3).add(V(j(0.25), -0.45 + j(0.25), j(0.25))).normalize(); Z.copy(out).add(V(j(0.5), 0.35 + j(0.4), j(0.5))); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y).normalize();
      const k = size * (1.15 - t * 0.45) * (0.55 + r() * 0.95); leaves.push([M().makeBasis(X.clone().multiplyScalar(k), Y.clone().multiplyScalar(k), Z.clone().multiplyScalar(k)).setPosition(p.addScaledVector(out, 0.008 + r() * 0.02)), new T.Color().setHSL(0.29 + j(0.045), 0.5 + j(0.12), 0.1 + r() ** 2 * 0.2 + t * 0.05)]);
    }
  }
  const shape = new T.PlaneGeometry(1, 1, 2, 3), p = shape.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5, s = Math.sign(p.getX(i)), w = [0.2, 0.47, 0.34, 0][Math.round(y * 3)]; p.setXYZ(i, s * w, y * 1.05 - (y < 0.1 && s ? 0.07 : 0), Math.abs(s) * 0.1 - y * y * 0.18); } shape.computeVertexNormals();
  const L = new T.InstancedMesh(shape, new T.MeshStandardMaterial({ map: leaf(), roughness: 0.5, side: T.DoubleSide }), leaves.length), S = new T.InstancedMesh(new T.CylinderGeometry(0.0055, 0.0055, 1, 5), mat('#5a5a32', 0.9), stems.length); leaves.forEach(([m, c], i) => { L.setMatrixAt(i, m); L.setColorAt(i, c); }); stems.forEach((m, i) => S.setMatrixAt(i, m));
  L.material.userData.shared = S.material.userData.shared = true; L.castShadow = L.receiveShadow = true; const g = new T.Group(); g.add(L, S); return g;
}
/** Where the vines go in the Plant den: over both bookcases, up the walls, round the TV and off the plant shelf. */
function overgrown() {
  let seed = 7; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647, j = k => (r() - 0.5) * 2 * k, all = [], TOP = 2.47;
  const fall = (x, y, z, long, out, sway = 0.05, size, thick) => { const flat = V(Math.abs(out.z), 0, Math.abs(out.x)), pts = []; for (let d = 0; d <= long + 0.001; d += Math.min(0.22, long / 3)) pts.push(V(x, Math.max(0.03, y - d), z).addScaledVector(flat, d ? j(sway) : 0).addScaledVector(out, d ? r() * 0.02 : 0)); all.push([pts, out, size, thick]); };
  const run = (a, b, dip, out, size, thick) => { const n = Math.ceil(a.distanceTo(b) / 0.3), pts = Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n).add(V(0, j(dip), 0)).addScaledVector(out, r() * 0.03)); all.push([pts, out, size, thick]); };
  for (const s of [-1, 1]) {
    const front = V(-s, 0, 0), x = s * 3.375, end = V(0, 0, 1); run(V(x, TOP + 0.02, -2.62), V(x, TOP + 0.02, 1.1), 0.022, front, 0.09, 60); run(V(s * 3.55, TOP + 0.05, 1.05), V(s * 3.55, TOP + 0.05, -2.6), 0.03, V(0, 1, 0), 0.1, 40); // along the top
    for (const [z, l] of [[-2.615, 2.15], [-0.805, 1.5], [-0.76, 2.05], [1.055, 2.35]]) { fall(x, TOP, z, l + j(0.15), front, 0.016, z < -1 || z > 1 ? 0.07 : 0.054, 50); if (z < -1 || z > 1) fall(x, TOP, z, l * (0.45 + r() * 0.25), front, 0.03, 0.078, 40); } // down the uprights, clear of the spines
    for (const z of [-2.1, -1.5, -0.35, 0.35]) fall(x + s * -0.02, TOP, z, 0.2 + r() * 0.16, front, 0.03, 0.062, 40); // short ones over the top shelf
    for (const [dx, l] of [[0.03, 2.35], [0.09, 1.5], [0.15, 2.2], [0.21, 1.75], [0.27, 1.95]]) fall(s * (3.39 + dx), TOP, 1.095, l, end, 0.06, 0.11, 50); // the end panels are covered
    for (const [x_, l] of [[3.44, 2], [3.56, 1.4]]) fall(s * x_, TOP, -2.655, l, V(0, 0, -1), 0.06, 0.09); for (const [x_, l] of [[3.44, 0.34], [3.55, 0.24]]) fall(s * x_, 2.44, -2.585, l, end, 0.03, 0.07); const wall = s * 3.685; run(V(wall, TOP + 0.1, 0.9), V(wall, 2.62, 3.1), 0.05, front, 0.09, 48); fall(wall, 2.62, 3.05, 1.75, front, 0.06, 0.09); fall(wall, 2.6, 1.17, 1.9, front, 0.04, 0.085); run(V(wall, 2.86, -3.1), V(wall, 2.8, 1), 0.05, front, 0.085, 40);
    fall(s * 1.475, 2.84, D2 - 0.03, 1.75, V(0, 0, -1), 0.02, 0.075); fall(s * 1.43, 2.92, D2 - 0.32, 0.5, V(0, 0, -1), 0.03, 0.075); run(V(s * 1.45, 2.925, D2 - 0.3), V(s * 0.75, 2.925, D2 - 0.31), 0.012, V(0, 0, -1), 0.07, 46); fall(s * 3.42, 2.84, D2 - 0.015, 2.3, V(0, 0, -1), 0.07, 0.095); run(V(s * 3.65, 2.84, D2 - 0.015), V(s * 1.5, 2.82, D2 - 0.015), 0.07, V(0, 0, -1), 0.09, 50); fall(s * 3.1, 2.84, D2 - 0.015, 0.6, V(0, 0, -1), 0.05, 0.08);
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + s, d = V(Math.cos(a), 0, Math.sin(a)); all.push([[V(s * 2.45, 2.2, 1.95), V(s * 2.45, 2.24, 1.95).addScaledVector(d, 0.13), V(s * 2.45, 2.02, 1.95).addScaledVector(d, 0.2), V(s * 2.45, 1.8 - r() * 0.3, 1.95).addScaledVector(d, 0.18)], d, 0.07, 46]); } // out of the hanging pots
  }
  const f = V(0, 0, 1), z = FRONT + 0.015; run(V(-3.65, 2.89, z), V(3.65, 2.89, z), 0.03, f, 0.08, 46); for (const [x, l] of [[-2.75, 0.42], [2.1, 0.3], [2.75, 0.36]]) fall(x, 2.88, z, l, f, 0.05, 0.08); fall(-3.58, 2.86, z, 2.3, f, 0.06, 0.095); fall(-3.36, 2.86, z, 1.5, f, 0.05, 0.085); fall(-2.1, 2.86, z, 0.75, f, 0.05, 0.08); fall(-1.23, 2.86, z, 1.55, f, 0.03, 0.07); fall(1.25, 2.86, z, 2.05, f, 0.035, 0.075); fall(3.58, 2.86, z, 2.5, f, 0.05, 0.095);
  for (const [x, l] of [[1.42, 0.95], [1.56, 0.4], [3.12, 0.45], [3.28, 1.4]]) fall(x, 2.35, FRONT + 0.25, l, f, 0.03, 0.07); return vines(all);
}

/* ---------- Shell pieces ---------- */
const FRONT = -D2, black = shared(mat('#0c0d11', 0.4)), inkMetal = shared(mat('#17181d', 0.38, { metalness: 0.6 }));
/** Floor to ceiling glass from x0 to x1 on the front (or back) wall, with the view a few metres outside. */
function glass(g, front, x0, x1, bays, view, [u0, u1], dim) {
  const s = front ? -1 : 1, z = s * D2, w = x1 - x0, mid = (x0 + x1) / 2, t = files.get(view);
  const far = plane(w * 1.9 + 5, (w * 1.9 + 5) / 2 / (u1 - u0) , new T.MeshBasicMaterial({ map: t ?? null, color: t ? new T.Color(dim, dim, dim) : '#1a2233', toneMapped: false }), mid * 1.25, front ? 2.5 : 2.05, z + s * 3.6), uv = far.geometry.attributes.uv; far.material.userData.shared = true; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); if (!front) far.rotation.y = Math.PI; g.add(far);
  for (let i = 0; i <= bays; i++) g.add(box(i % bays ? 0.045 : 0.08, HIGH, 0.09, inkMetal, clampTo(x0 + (w * i) / bays, x0 + 0.04, x1 - 0.04), HIGH / 2, z + s * 0.05));
  for (const y of [0.05, HIGH - 0.05]) g.add(box(w, 0.1, 0.09, inkMetal, mid, y, z + s * 0.05));
}
const clampTo = (v, a, b) => Math.min(b, Math.max(a, v));
function walls(g, { front, side, back = side, from = -W2, glazed }) {
  g.add(sheet(W2 - from, HIGH, front, (W2 + from) / 2, HIGH / 2, FRONT)); if (!glazed) { const b = sheet(W2 * 2, HIGH, back, 0, HIGH / 2, D2); b.rotation.y = Math.PI; g.add(b); }
  for (const s of [-1, 1]) { const w = sheet(D2 * 2, HIGH, side, s * W2, HIGH / 2, 0); w.rotation.y = (-s * Math.PI) / 2; g.add(w); }
}
function skirting(g, m) { for (const [w, x, z, r] of [[W2 * 2, 0, -D2, 0], [W2 * 2, 0, D2, 0], [D2 * 2, -W2, 0, Math.PI / 2], [D2 * 2, W2, 0, Math.PI / 2]]) { const s = box(w, 0.09, 0.026, m, x, 0.045, z); s.rotation.y = r; g.add(s); } }
const floorOf = m => { const f = sheet(W2 * 2, D2 * 2, m, 0, 0, 0); f.rotation.x = -Math.PI / 2; f.userData.kind = 'floor'; return f; };
const ceilingOf = (m, y = HIGH) => { const c = m.userData.size ? sheet(W2 * 2, D2 * 2, m, 0, y, 0) : plane(W2 * 2, D2 * 2, m, 0, y, 0); c.rotation.x = Math.PI / 2; return c; };
/** A lowered border around the ceiling. */
function soffit(g, m, wide, deep) { const y = HIGH - deep / 2; for (const s of [-1, 1]) g.add(lay(box(W2 * 2, deep, wide, m, 0, y, s * (D2 - wide / 2))), lay(box(wide, deep, D2 * 2 - wide * 2, m, s * (W2 - wide / 2), y, 0))); g.children.slice(-4).forEach(o => { o.castShadow = false; }); }
/** Many thin upright slats, drawn in one go. top(x) is how high they reach. */
function slats(m, x0, x1, step, wide, deep, z, top, bottom = 0) { const n = Math.floor((x1 - x0) / step), s = new T.InstancedMesh(new T.BoxGeometry(wide, 1, deep), m, n), M = new T.Matrix4(), q = new T.Quaternion(); for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * step, h = Math.max(0.001, top(x) - bottom); s.setMatrixAt(i, M.compose(new T.Vector3(x, bottom + h / 2, z), q, new T.Vector3(1, h, 1))); } s.castShadow = s.receiveShadow = true; return s; }
/** Strips along the front of the console shelves, and light on the wall below each. */
function shelfLight(g, color, edge, solid) {
  const wash = (w, h, y, up) => { const p = spill(w, h, color, solid ? 0.85 : 0.55, 2.35, y, FRONT + (solid ? 0.034 : 0.012), up); if (solid) p.material.blending = 1; return p; };  for (const y of [0.8, 1.3, 1.8]) { g.add(box(1.82, 0.008, 0.012, lit(color), 2.35, y - 0.021, FRONT + 0.03), wash(1.86, 0.46, y - 0.25)); if (edge) g.add(box(1.86, 0.014, 0.006, lit(edge), 2.35, y, FRONT + 0.363)); } g.add(wash(1.86, 0.4, 2.02, true)); }

/* ---------- Seats that belong to a look ---------- */
function sofa(m, wide = 2.3, low = 0.62) { // three deep cushions, soft edges
  const g = new T.Group(), n = 3, cw = (wide - 0.42) / n; g.add(lay(box(wide, 0.2, 0.92, m, 0, 0.18, 0, 0.05)), lay(box(wide, low - 0.18, 0.24, m, 0, 0.18 + (low - 0.18) / 2, 0.36, 0.09)));
  for (const s of [-1, 1]) g.add(lay(box(0.21, 0.4, 0.94, m, s * (wide / 2 - 0.105), 0.32, 0, 0.08)));
  for (let i = 0; i < n; i++) { const x = (i - 1) * cw; g.add(lay(box(cw - 0.012, 0.2, 0.7, m, x, 0.36, -0.1, 0.07))); const b = lay(box(cw - 0.03, 0.4, 0.2, m, x, 0.6, 0.2, 0.09)); b.rotation.x = 0.2; g.add(b); } g.add(under(wide * 1.25, 1.5, 0, 0, 0.75)); return g;
}
const pillow = (m, x, z, turn, s = 0.42) => { const g = new T.Mesh(new T.SphereGeometry(0.5, 28, 20), m), p = g.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)], k = v => Math.sign(v) * Math.min(0.5, Math.abs(v * 2) ** 0.5 * 0.5); p.setXYZ(i, k(a), k(b), c * 0.36 * (1 - Math.abs(a * b) * 1.4)); } g.geometry.computeVertexNormals(); g.scale.setScalar(s); g.position.set(x, 0.66, z); g.rotation.set(0.32, turn, turn * 0.25); g.castShadow = g.receiveShadow = true; return g; };
export function beanbag(m, piping) {
  const g = new T.Group(), o = new T.Mesh(new T.SphereGeometry(0.5, 48, 36), m), p = o.geometry.attributes.position, shape = (x, y, z) => { const back = clampTo((z + 0.1) / 0.5, 0, 1), r = 1 + 0.1 * Math.sin(Math.atan2(z, x) * 5 + y * 4) * (1 - y * y * 3) * 0.35; return [x * r * 0.98, Math.max(0.005, (y + 0.36) * (0.62 + back * 0.62)), z * r + back * Math.max(0, y) * 0.16]; };
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...shape(p.getX(i), p.getY(i), p.getZ(i))); o.geometry.computeVertexNormals(); const uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.5, uv.getY(i) * 2.4); o.castShadow = o.receiveShadow = true; g.add(o);
  if (piping) for (const [a, c] of [[0, piping[0]], [1, piping[1]]]) { const pts = []; for (let i = 0; i <= 40; i++) { const t = a ? (i / 40) * Math.PI * 2 : -0.35 + (i / 40) * (Math.PI + 0.7), v = a ? [Math.cos(t) * 0.485, -0.33, Math.sin(t) * 0.485] : [Math.cos(t) * 0.5, Math.sin(t) * 0.5, 0.06 + 0.05 * Math.sin(t)]; const q = shape(...v); pts.push(new T.Vector3(q[0] * 1.012, q[1] + (a ? 0.012 : 0.006), q[2] * 1.012)); } g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 70, 0.0085, 6), lit(c))); }
  g.add(under(1.5, 1.5, 0, 0, 0.7)); if (piping) { const u = bloom(1.7, 1.7, piping[1], 0.4, 0, 0.022, 0); u.rotation.x = -Math.PI / 2; u.renderOrder = 2; g.add(u); } return g;
}

/* ---------- The four looks ---------- */

export const LOOKS = {
  lodge: {
    name: 'Lodge', neon: '#ffb066', wood: 'walnut', needs: ['slate', 'plaster', 'herringbone', 'veneer', 'weave', 'forest'], strips: '#ffc98a', halo: 0.34, hung: [0, 3, 4, 5], exposure: 1.5,
    lights: { sky: ['#b4c2e6', '#5b5048', 0.85], key: ['#ffe9d2', 15], neon: ['#ffb873', 1.8], tv: ['#ffcfa0', 1.7, 0, 0.7, -2.72], left: ['#ffd9b0', 2.6, -0.5, 2.74, -2.84], right: ['#ffd9b0', 2.6, 2, 2.74, -2.84], lamp: ['#ffc98a', 3.4], rear: ['#9fb4e6', 9, 0, 1.9, 2.4], shelf: ['#ffe2c0', 2.4] },
    shell(g) {
      const stone = scan('slate', '#b9bdc6', { rough: 1.1, bump: 1.9 }), dusk = scan('plaster', '#77726e', { rough: 0.95 });
      walls(g, { front: stone, side: dusk, from: -1.42, glazed: true }); const seam = shared(mat('#17161a', 1)); for (const x of [0.32, 2.05]) g.add(box(0.007, HIGH, 0.004, seam, x, HIGH / 2, FRONT + 0.001)); for (const [x, y, w] of [[-0.55, 1.95, 1.74], [-0.55, 0.62, 1.74], [1.185, 1.3, 1.73], [2.875, 2.3, 1.65], [2.875, 0.98, 1.65]]) g.add(box(w, 0.007, 0.004, seam, x, y, FRONT + 0.001));
      glass(g, true, -W2, -1.42, 2, 'forest', [0.02, 0.5], 0.95); glass(g, false, -W2, W2, 5, 'forest', [0.2, 1], 0.95); skirting(g, black);
      g.add(floorOf(scan('herringbone', '#8f8078', { rough: 0.8, envMapIntensity: 1.3 })), ceilingOf(scan('plaster', '#7c7976', { rough: 1 }))); g.add(lay(box(W2 * 2, 0.16, 0.03, scan('plaster', '#7c7976'), 0, HIGH - 0.08, FRONT + 0.24)), box(5.1, 0.02, 0.02, lit('#ffe0b8'), 1.14, HIGH - 0.03, FRONT + 0.19), spill(5.12, 1.5, '#ffc48c', 0.42, 1.14, HIGH - 0.75, FRONT + 0.014));
    },
    stand(g, wood) {
      g.add(lay(box(2.74, 0.27, 0.42, wood, 0, 0.305, FRONT + 0.23)), box(2.76, 0.012, 0.44, shared(mat('#26221f', 0.4)), 0, 0.445, FRONT + 0.23), slats(wood, 0.47, 1.35, 0.024, 0.015, 0.012, FRONT + 0.446, () => 0.43, 0.18), box(0.88, 0.2, 0.006, black, 0, 0.3, FRONT + 0.441), box(2.5, 0.01, 0.01, lit('#ffdcae'), 0, 0.17, FRONT + 0.06), box(2.6, 0.008, 0.01, lit('#ffdcae'), 0, 0.456, FRONT + 0.012));
      g.add(spill(2.9, 0.17, '#ffb673', 0.6, 0, 0.085, FRONT + 0.016), spill(2.9, 0.75, '#ffb673', 0.36, 0, 0.83, FRONT + 0.016, true)); const f = bloom(3.6, 1.3, '#ffa860', 0.26, 0, 0.008, FRONT + 0.34); f.rotation.x = -Math.PI / 2; g.add(f, under(2.9, 0.8, 0, FRONT + 0.24, 0.5, 0.006));
    },
    rug: ['weave', '#cfc6bc', 1.15, 3.4, 2.3],
    async seats(g) { for (const s of [-1, 1]) { const c = await prop('chair', 0.9, s * 0.78, 0, 0, Math.PI + s * -0.2); if (c) g.add(c, under(1.2, 1.2, s * 0.78, 0, 0.7)); } const t = await prop('table', 0.5, 0, 0, 0.08); if (t) g.add(t, mug(0.12, 0.5, 0.02, '#cfc7bb')); const b = stack(-0.12, 0.5, 0.12, [[0.2, 0.025, '#3d4148'], [0.18, 0.03, '#c9bfae']]); g.add(b); },
    async props(g) {
      g.add(floorLamp(inkMetal, '#ffdcae', '#ffa24a'), books(-1.33, 0.452, FRONT + 0.2, [[0.03, 0.22, '#d8d3c9'], [0.022, 0.2, '#3a3d42'], [0.034, 0.23, '#b9b1a4'], [0.02, 0.19, '#5a4a3c']]), stack(0.46, 0.452, FRONT + 0.24, [[0.19, 0.024, '#d6d0c4'], [0.17, 0.022, '#3d3f45']]));
      const ring = new T.Mesh(new T.TorusGeometry(0.06, 0.022, 16, 40), mat('#9a948c', 0.8)); ring.position.set(-0.5, 0.532, FRONT + 0.22); ring.rotation.y = 0.4; ring.castShadow = true; g.add(ring);
      const all = await Promise.all([prop('vase-tall', 0.27, 1.27, 0.452, FRONT + 0.2, 0.4, { color: '#1d1c1f', rough: 0.55 }), prop('vase-wide', 0.17, 1.13, 0.452, FRONT + 0.26, 0, { color: '#4a4440', rough: 0.6 }), prop('plant-tall', 1.35, -3.2, 0, 2.6, 0.5), prop('plant-aloe', 0.24, -3.5, 2.46, -2.3), prop('vase-wide', 0.26, -3.5, 2.46, 0.6, 0, { color: '#5b5049', rough: 0.7 }), prop('horse', 0.3, 3.5, 2.46, -2.3, -Math.PI / 2, { color: '#2a211a', rough: 0.45, metal: 0.5 }), prop('vase-tall', 0.32, 3.5, 2.46, 0.7, 0, { color: '#8a7d6e', rough: 0.7 })]); g.add(...all.filter(Boolean), under(0.8, 0.8, -3.2, 2.6));
    },
  },
  plants: {
    name: 'Plant den', table: true, neon: '#ff9a4d', wood: 'oak', needs: ['plaster', 'planks', 'veneer', 'teddy', 'cord', 'velvet'], strips: '#ffe2b8', halo: 0.3, exposure: 1.02,
    lights: { sky: ['#eef3ff', '#9a8a78', 1.0], key: ['#fff6ea', 22], neon: ['#ff9a4d', 2.2], tv: ['#ff8a3c', 2.6, -1.3, 0.75, -2.8], left: ['#fff1e0', 2.2, -1.6, 1.8, -0.4], right: ['#fff1e0', 2.2, 1.6, 1.8, -0.4], lamp: ['#ffcf96', 3], rear: ['#f3f4ff', 3.4, 0, 1.7, 1.6], shelf: ['#ffe6c4', 2.4] },
    shell(g) {
      walls(g, { front: scan('plaster', '#2b3a37', { rough: 0.9 }), side: scan('plaster', '#f3ede2', { rough: 0.95 }) }); g.add(floorOf(scan('planks', '#e8c79c', { rough: 0.9 })), ceilingOf(scan('plaster', '#f7f3ea', { rough: 1 }))); skirting(g, shared(mat('#ece7dd', 0.6)));
      const ash = scan('veneer', '#e2a878', { rough: 0.6 }), warm = lit('#ffac66'); for (const [x, y, h] of [[-1.72, 2.12, 0.86], [-1.5, 1.98, 0.86]]) g.add(lay(box(0.085, h, 0.04, ash, x, y, FRONT + 0.05, 0.006)), box(0.012, h, 0.02, warm, x + 0.05, y, FRONT + 0.03), bloom(0.7, h * 1.7, '#ff8a3c', 0.42, x + 0.05, y, FRONT + 0.008));
      g.add(lay(box(1.86, 0.03, 0.24, ash, 2.35, 2.33, FRONT + 0.12, 0.004)));
    },
    stand(g, wood) { const white = shared(mat('#ece8df', 0.5)); g.add(lay(box(2.74, 0.035, 0.46, wood, 0, 0.432, FRONT + 0.25, 0.006)), box(2.62, 0.3, 0.4, white, 0, 0.262, FRONT + 0.24, 0.006), box(2.5, 0.1, 0.34, black, 0, 0.055, FRONT + 0.22)); for (const x of [-0.87, 0, 0.87]) for (const y of [0.19, 0.335]) g.add(box(0.85, 0.138, 0.01, white, x, y, FRONT + 0.443, 0.004), box(0.14, 0.01, 0.014, inkMetal, x, y + 0.03, FRONT + 0.452)); g.add(under(3, 0.9, 0, FRONT + 0.26, 0.6, 0.006), bloom(3.4, 1.9, '#ff8a45', 0.3, 0, 1.5, FRONT + 0.01)); },
    rug: ['weave', '#efe5d2', 1.2, 3.3, 2.2],
    async seats(g) { const m = scan('teddy', '#fff6e8', { rough: 1, bump: 1.5 }); g.add(sofa(m, 2.36), pillow(scan('cord', '#2c5a48', { bump: 1.4 }), -0.86, 0.02, 0.5), pillow(scan('velvet', '#1d4236'), -0.55, 0.06, 0.15, 0.38), pillow(scan('cord', '#7d8f5a', { bump: 1.4 }), 0.88, 0.02, -0.5)); const p = await prop('pillows', 0.36, 0.42, 0.46, 0.02, Math.PI - 0.1); if (p) { p.scale.multiplyScalar(0.9); g.add(p); } },
    async props(g) {
      g.add(mushroom(-1.24, 0.45, FRONT + 0.25, 1.05), globe(1.25, 0.45, FRONT + 0.22, 0.075), floorLamp(scan('veneer', '#c99a6a'), '#fff0d6', '#ffbe72'));
      const pouf = lay(box(0.74, 0.32, 0.52, scan('teddy', '#e9dcc6', { bump: 1.5 }), 0, 0.16, 0.24, 0.1)), tray = tube(0.2, 0.2, 0.018, scan('veneer', '#8a5a38', { rough: 0.5 }), 0, 0.33, 0.24, 40); g.add(pouf, tray, under(1.1, 0.9, 0, 0.24, 0.7, 0.024), mug(0.1, 0.338, 0.3, '#2f5d4a'));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = i * 2.1, c = tube(0.0025, 0.0025, 0.72, inkMetal, s * 2.45 + Math.cos(a) * 0.06, 2.6, 1.95 + Math.sin(a) * 0.06, 5); c.rotation.set(Math.sin(a) * -0.16, 0, Math.cos(a) * 0.16); g.add(c); }
      g.add(overgrown()); const L = FRONT + 0.13, all = await Promise.all([prop('plant-aloe', 0.19, -0.06, 0.338, 0.22, 1), prop('plant-leafy', 0.42, 1.68, 2.345, L, 0.3), prop('plant-aloe', 0.22, 2.06, 2.345, L, 1.2), prop('plant-leafy', 0.36, 2.5, 2.345, L, 2.4), prop('plant-aloe', 0.2, 2.98, 2.345, L, 3), prop('plant-tall', 1.3, -1.52, 0, FRONT + 0.4, 0.4), prop('plant-leafy', 0.85, -3.28, 0, 2.75, 0.6), prop('plant-tall', 1.5, 3.25, 0, 2.7, 2), prop('plant-leafy', 0.46, -3.5, 2.46, -2.3, 1), prop('plant-leafy', 0.44, -3.5, 2.46, -0.7, 2.2), prop('plant-aloe', 0.27, -3.5, 2.46, 0.6), prop('plant-leafy', 0.46, 3.5, 2.46, -2.2, 3), prop('plant-aloe', 0.27, 3.5, 2.46, -1.2), prop('plant-leafy', 0.44, 3.5, 2.46, 0.4, 5), prop('plant-leafy', 0.44, -2.45, 2.06, 1.95, 1), prop('plant-leafy', 0.44, 2.45, 2.06, 1.95, 4), prop('plant-aloe', 0.24, -3.5, 2.46, -1.5), prop('plant-leafy', 0.6, 3.3, 0, 1.5, 2)]);
      g.add(...all.filter(Boolean), under(0.7, 0.7, -1.52, FRONT + 0.4), under(1, 1, -3.28, 2.75), under(0.9, 0.9, 3.25, 2.7));
    },
  },
  skyline: {
    name: 'Skyline', table: true, neon: '#ff3fa4', wood: 'black', needs: ['plaster', 'planks', 'leather', 'teddy', 'city', 'clouds'], strips: '#35e4ff', edge: '#ff3fa4', halo: 0.5, hung: [0, 3, 4, 5], exposure: 1.1,
    lights: { sky: ['#a3b0f0', '#4a3a5c', 1.35], key: ['#dfe2ff', 20], neon: ['#ff3fa4', 4], tv: ['#ff5aa6', 3], left: ['#22d4ff', 11, -2.3, 2.5, -0.3], right: ['#ff3fa4', 11, 2.3, 2.5, -0.3], lamp: ['#22d4ff', 5, -1.6, 0.6, 1.2], rear: ['#c0a8f2', 11, 0, 2, 2], shelf: ['#8cecff', 4] },
    shell(g) {
      const panel = scan('plaster', '#3a3c48', { rough: 0.5, bump: 0.5 }), side = scan('plaster', '#3a3a48', { rough: 0.7 }); walls(g, { front: panel, side, from: -1.42, glazed: true });
      const seam = shared(mat('#050508', 0.9)); for (const x of [-1.3, 1.3]) g.add(box(0.012, HIGH, 0.006, seam, x, HIGH / 2, FRONT + 0.002)); for (const y of [0.72, 2.38]) g.add(box(5.1, 0.012, 0.006, seam, 1.14, y, FRONT + 0.002)); for (const x of [-0.45, 0.42, 2.35]) g.add(box(0.012, HIGH - 2.38, 0.006, seam, x, (HIGH + 2.38) / 2, FRONT + 0.002));
      glass(g, true, -W2, -1.42, 2, 'city', [0.16, 0.56], 1.2); glass(g, false, -W2, W2, 5, 'city', [0, 1], 1.2); skirting(g, black); g.add(floorOf(scan('planks', '#8f9ab0', { rough: 0.6, envMapIntensity: 1.5 })));
      const t = files.get('clouds'); g.add(ceilingOf(shared(new T.MeshBasicMaterial({ map: t ?? null, color: t ? '#ffffff' : '#141622' })))); soffit(g, shared(mat('#101117', 0.5)), 0.34, 0.1); const cy = lit('#19c8ff'), mg = lit('#ff2f9c'), y = HIGH - 0.11, a = W2 - 0.35, b = D2 - 0.35;
      g.add(line([[-a, y, b], [-a, y, -b], [0, y, -b]], cy, 0.011), line([[0, y, -b], [a, y, -b], [a, y, b], [-a, y, b]], mg, 0.011)); g.add(spill(2.6, 0.8, '#27dcff', 0.32, -0.1, HIGH - 0.5, FRONT + 0.012), spill(2.6, 0.8, '#ff3fa4', 0.36, 2.4, HIGH - 0.5, FRONT + 0.012));
      for (const [s, c] of [[-1, '#27dcff'], [1, '#ff3fa4']]) { const w = spill(D2 * 2, 0.9, c, 0.36, s * (W2 - 0.012), HIGH - 0.55, 0); w.rotation.y = (-s * Math.PI) / 2; g.add(w); }
    },
    stand(g, wood) { g.add(lay(box(2.74, 0.3, 0.44, wood, 0, 0.3, FRONT + 0.24, 0.01)), box(2.76, 0.012, 0.46, shared(mat('#08090c', 0.12)), 0, 0.446, FRONT + 0.24), box(2.72, 0.012, 0.01, lit('#19c8ff'), 0, 0.165, FRONT + 0.464), spill(3, 0.15, '#27dcff', 0.6, 0, 0.075, FRONT + 0.016)); for (const x of [-0.46, 0.46]) g.add(box(0.006, 0.26, 0.004, black, x, 0.3, FRONT + 0.461)); const f = bloom(3.8, 1.5, '#1fb4e0', 0.34, 0, 0.008, FRONT + 0.5); f.rotation.x = -Math.PI / 2; g.add(f); },
    rug: ['teddy', '#5a5b6b', 0.9, 3.4, 2.3],
    async seats(g) { const m = scan('leather', '#3b3b45', { rough: 0.75, bump: 1.4 }); for (const [x, z, k, r, p] of [[-0.75, 0, 1.06, 0.18, ['#2ff0ff', '#ff3fa4']], [0.74, 0.06, 1, -0.2, ['#2ff0ff', '#ff3fa4']]]) { const b = beanbag(m, p); b.position.set(x, 0, z); b.scale.setScalar(k); b.rotation.y = r; g.add(b); } },
    async props(g) {
      const t = new T.Mesh(new T.CylinderGeometry(0.4, 0.25, 0.32, 6, 1), new T.MeshStandardMaterial({ color: '#0a0b10', roughness: 0.14, metalness: 0.3, flatShading: true, envMapIntensity: 1.6 })); t.position.set(0, 0.17, 0.24); t.rotation.y = 0.3; t.castShadow = true; const under_ = bloom(1.6, 1.6, '#8a4dff', 0.4, 0, 0.026, 0.24); under_.rotation.x = -Math.PI / 2; under_.renderOrder = 2; g.add(t, under(1.1, 1.1, 0, 0.24, 0.7, 0.024), under_);
      for (const [x, c, s] of [[-1.66, '#27dcff', 1], [1.72, '#ff3fa4', 1]]) g.add(box(0.035, 1.5, 0.035, lit(c), x, 0.78, 1.36, 0.012), tube(0.1, 0.11, 0.03, inkMetal, x, 0.015, 1.36), under(0.5, 0.5, x, 1.36)); // light tubes either side of the seats
      const all = await Promise.all([prop('ottoman', 0.36, 1.62, 0, 0.35, 0.3, { color: '#3a3a42', keep: true }), prop('plant-tall', 1.35, -3.22, 0, 2.72, 0.3, { color: '#8fa0b8', keep: true }), prop('plant-aloe', 0.13, 0.05, 0.33, 0.26, 0, { color: '#b8c4dd', keep: true }), prop('bull', 0.34, -3.5, 2.46, -2.3, Math.PI / 2, { color: '#24242c', rough: 0.25, metal: 0.8 }), prop('lion', 0.34, 3.5, 2.46, -2.3, -Math.PI / 2, { color: '#24242c', rough: 0.25, metal: 0.8 })]); g.add(...all.filter(Boolean), under(0.9, 0.9, -3.22, 2.72), under(0.9, 0.8, 1.62, 0.35, 0.6));
    },
  },
  starlight: {
    name: 'Starlight', table: true, neon: '#c86bff', wood: 'white', needs: ['plaster', 'boards', 'velvet', 'veneer', 'weave'], strips: '#35dcff', edge: '#ff8ae0', halo: 0.2, solid: true, exposure: 1.08,
    lights: { sky: ['#e2e6ff', '#6f625c', 0.8], key: ['#fff3e2', 19], neon: ['#c86bff', 1.8], tv: ['#b06bff', 1.6, 0, 0.12, -2.3], left: ['#ffedd6', 3, -2.2, 2.4, -1], right: ['#ffedd6', 3, 2.2, 2.4, -1], lamp: ['#d79bff', 2.6], rear: ['#ffefdf', 6, 0, 2.2, 1.6], shelf: ['#39d6ff', 5.5, 2.35, 1.5, -2.7] },
    shell(g) {
      const white = scan('plaster', '#d9d6d8', { rough: 0.9 }), grey = scan('plaster', '#b4b1b6', { rough: 0.95 }); walls(g, { front: white, side: grey, back: scan('weave', '#67636c', { bump: 1.2 }) }); skirting(g, shared(mat('#cfccd0', 0.5)));
      const groove = shared(mat('#1c1a20', 1)), B = D2 - 0.004; for (const s of [-1, 1]) g.add(line([[s * 3.2, 0, B], [s * 3.2, 0.8, B], [s * 2.75, 1.1, B], [s * 1.3, 1.1, B], [s * 1.3, HIGH, B]], groove, 0.007), line([[s * 1.3, 1.1, B], [s * 0.95, 0.85, B], [s * 0.95, 0, B]], groove, 0.007), line([[s * 1.3, 2.45, B], [s * 3.7, 2.45, B]], groove, 0.007)); // stitched panels behind the couch
      g.add(line([[-W2 + 0.02, 0.1, B - 0.01], [-W2 + 0.02, HIGH - 0.12, B - 0.01]], lit('#ffe2b8'), 0.008), line([[W2 - 0.02, 0.1, B - 0.01], [W2 - 0.02, HIGH - 0.12, B - 0.01]], lit('#ffe2b8'), 0.008)); for (const s of [-1, 1]) { const w = spill(HIGH, 0.7, '#ffc88c', 0.34, s * (W2 - 0.36), HIGH / 2, D2 - 0.008); w.rotation.set(0, Math.PI, (s * Math.PI) / 2); g.add(w); } g.add(floorOf(scan('boards', '#c0a490', { rough: 0.7, envMapIntensity: 1.3 })));
      const sky = shared(new T.MeshBasicMaterial({ toneMapped: false, map: shadeOf(1024, 1024, (c, w) => { const s = c.createRadialGradient(w * 0.45, w * 0.5, 40, w / 2, w / 2, w * 0.7); s.addColorStop(0, '#0b2230'); s.addColorStop(1, '#030a10'); c.fillStyle = s; c.fillRect(0, 0, w, w); let r = 11; const n = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 760; i++) { const x = n() * w, y = n() * w, k = n() ** 5, a = 0.3 + 0.7 * n(); if (k > 0.45) { const h = c.createRadialGradient(x, y, 0, x, y, 9); h.addColorStop(0, `rgba(190,230,255,${0.5 * k})`); h.addColorStop(1, 'transparent'); c.fillStyle = h; c.fillRect(x - 9, y - 9, 18, 18); } c.fillStyle = `rgba(${n() > 0.7 ? '255,236,210' : '222,240,255'},${a})`; c.beginPath(); c.arc(x, y, 0.55 + k * 1.7, 0, 7); c.fill(); } }) }));
      g.add(ceilingOf(sky)); soffit(g, scan('plaster', '#e3e0e2', { rough: 0.95 }), 0.62, 0.12); const cool = lit('#fff0dc'), y = HIGH - 0.121; for (const s of [-1, 1]) { g.add(box(0.03, 0.004, D2 * 2 - 0.5, black, s * (W2 - 0.4), y, 0)); for (const z of [-2, -0.2, 1.6]) g.add(box(0.03, 0.006, 0.62, cool, s * (W2 - 0.4), y - 0.001, z)); g.add(box(0.7, 0.006, 0.03, cool, s * 1.5, y, FRONT + 0.4)); }
      const top = x => (x < -2.05 ? 0.92 : x < -1.42 ? 0.92 + ((x + 2.05) / 0.63) * 1.5 : x < 1.38 ? 2.42 : x < 1.75 ? 2.42 + ((x - 1.38) / 0.37) * 0.41 : HIGH - 0.12), rib = shared(mat('#cbc7c9', 0.7)), led = lit('#ffe2b8');
      g.add(slats(rib, -W2, W2, 0.044, 0.026, 0.03, FRONT + 0.012, top)); const z = FRONT + 0.034, path = [[-W2, 0.92, z], [-2.05, 0.92, z], [-1.42, 2.42, z], [1.38, 2.42, z], [1.75, 2.83, z]]; g.add(line(path, led, 0.009)); g.add(spill(2.8, 0.36, '#ffc27c', 0.55, -0.02, 2.6, FRONT + 0.01, true), spill(1.65, 0.3, '#ffc27c', 0.5, -2.87, 1.07, FRONT + 0.01, true)); const d = spill(1.66, 0.34, '#ffc27c', 0.5, -1.88, 1.73, FRONT + 0.01, true); d.rotation.z = Math.PI + Math.atan2(1.5, 0.63); g.add(d);
      [['#48dcff', -2.02], ['#f3ecff', -1.9], ['#ff9be6', -1.78]].forEach(([c, x]) => { const b = box(0.055, 0.3, 0.012, lit(c), x, 2.62, FRONT + 0.012); b.rotation.z = -0.62; g.add(b); });
      for (const s of [-1, 1]) { const m = lit(s < 0 ? '#35d4ff' : '#ffd6a2'), pts = [[0, 0.1], [0, 1], [0.2, 1.24], [0.2, 2.1], [0, 2.34], [0, 2.83]]; for (const k of [0, 0.09]) g.add(line(pts.map(([u, v]) => [s * (W2 - 0.006), v, 1.19 + k + (s < 0 ? u : u) * 0.45]), m, 0.006)); } // traced lines on the side walls, just past the bookcases
    },
    stand(g, wood) { g.add(lay(box(2.74, 0.26, 0.42, wood, 0, 0.32, FRONT + 0.25, 0.008)), box(2.7, 0.01, 0.01, lit('#c46bff'), 0, 0.185, FRONT + 0.42), spill(3, 0.18, '#c07bff', 0.75, 0, 0.09, FRONT + 0.05)); for (const x of [-0.46, 0.46]) g.add(box(0.005, 0.24, 0.004, shared(mat('#8d8a92', 0.6)), x, 0.32, FRONT + 0.461)); const f = bloom(3.8, 1.5, '#b06bff', 0.34, 0, 0.008, FRONT + 0.4); f.rotation.x = -Math.PI / 2; g.add(f, under(2.9, 0.8, 0, FRONT + 0.26, 0.4, 0.006)); },
    rug: ['weave', '#7d7a82', 0.9, 3.2, 2.1],
    async seats(g) { g.add(sofa(scan('velvet', '#8f8a8f', { bump: 1.3 }), 2.4), pillow(scan('velvet', '#3a3740'), -0.8, 0.02, 0.45), pillow(scan('weave', '#b8a894'), 0.86, 0.02, -0.45)); },
    async props(g) {
      const smoked = new T.MeshStandardMaterial({ color: '#0b0c10', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.8 }), white = shared(mat('#d8d5d9', 0.5)); g.add(box(0.95, 0.03, 0.5, smoked, 0, 0.315, 0.24, 0.006), box(0.9, 0.2, 0.44, white, 0, 0.13, 0.24, 0.008), box(0.86, 0.008, 0.4, lit('#c46bff'), 0, 0.03, 0.24), under(1.4, 1, 0, 0.24, 0.6, 0.024), stack(0.22, 0.33, 0.26, [[0.2, 0.024, '#c9c4cc'], [0.17, 0.02, '#4a4553']]));
      g.add(box(1.15, 0.36, 0.36, white, -2.78, 0.2, FRONT + 0.22, 0.008), box(1.15, 0.012, 0.01, lit('#ff76da'), -2.78, 0.3, FRONT + 0.405), box(1.1, 0.01, 0.32, glow('#ffe2c0', 1), -2.78, 0.384, FRONT + 0.22), bloom(1.8, 1.2, '#ffcf9a', 0.3, -2.78, 0.6, FRONT + 0.05), under(1.5, 0.8, -2.78, FRONT + 0.22, 0.5, 0.006)); // a lit plinth under the poster
      g.add(tube(0.1, 0.11, 0.03, white, lampAt[0], 0.015, lampAt[1]), box(0.04, 1.5, 0.04, lit('#cf8bff'), lampAt[0], 0.78, lampAt[1], 0.014), under(0.5, 0.5, ...lampAt));
      const ink = { color: '#17161b', rough: 0.35, metal: 0.4 }, y = 0.39, z = FRONT + 0.22, all = await Promise.all([prop('bull', 0.42, -3.12, y, z, 0.4, ink), prop('lion', 0.46, -2.74, y, z, 0.1, ink), prop('bust', 0.42, -2.38, y, z, -0.2, { color: '#bdb8bd', rough: 0.5, metal: 0 }), prop('horse', 0.3, -3.5, 2.46, -2.3, Math.PI / 2, { color: '#c9c5cc', rough: 0.3, metal: 0.4 }), prop('bust', 0.33, 3.5, 2.46, -2.3, -Math.PI / 2, ink), prop('plant-aloe', 0.16, -0.24, 0.33, 0.22)]); g.add(...all.filter(Boolean));
    },
  },
};
/** Bookcase finishes: name, tint, the back panel, and whether the grain shows. */
export const WOODS = { walnut: ['Walnut', '#7d5138', '#2c1d15', true, 0.55], oak: ['Oak', '#dfb588', '#7b5b3b', true, 0.6], cherry: ['Cherry', '#6e3423', '#2a130d', true, 0.4], black: ['Black', '#1c1d22', '#0b0c0f', false, 0.35], white: ['White', '#dedbdb', '#a9a6aa', false, 0.5], navy: ['Navy', '#1d2c57', '#121b36', false, 0.5], green: ['Green', '#2c4a3a', '#1a2d23', false, 0.5] };
export { shelfLight, skirting, black, inkMetal, under, spill, files, FRONT };
/** Rooms saved before the looks existed. */
export const RENAMED = { night: 'starlight', den: 'plants', arcade: 'skyline', loft: 'lodge' };
