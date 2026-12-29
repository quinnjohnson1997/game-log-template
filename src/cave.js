// The 3D game cave: how the room is set up, and pictures added to its walls. Kept in the settings table.
const save = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value).run();
const load = async (env, key) => (await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first())?.value ?? null;
const PICTURE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Where a game's upright cover is. Looked up once and kept, then again after two weeks if there wasn't one, or when the match or title changes. */
export async function coverLink(env, e, find) {
  const key = `case-${e.id}`, of = `${e.steam_id ?? ''}|${e.lookup || e.title}|${find.with ?? ''}`, kept = JSON.parse((await load(env, key)) ?? 'null');
  if (kept?.of === of && (kept.url || Date.now() - kept.at < 14 * 864e5)) return kept.url;
  const url = await find(e); await save(env, key, JSON.stringify({ of, url, at: Date.now() })); return url;
}
export const readRoom = async env => JSON.parse((await load(env, 'cave')) ?? 'null');
/** False when it's too big to be a room. */
export async function saveRoom(env, room) {
  const text = JSON.stringify(room); if (text.length > 20000) return false;
  await save(env, 'cave', text); return true;
}
/** Blurred colours of each game's art for its spine: { entry id: "art id.colours" }. Worked out once in the browser, then kept. */
export const readSpines = async env => JSON.parse((await load(env, 'spines')) ?? '{}');
export async function saveSpines(env, more) {
  const good = Object.entries(more).filter(([id, v]) => /^\d{1,9}$/.test(id) && typeof v === 'string' && /^[a-z0-9]{1,8}\.[A-Za-z0-9+/]{160}$/.test(v)).slice(0, 200);
  const all = { ...(await readSpines(env)), ...Object.fromEntries(good) }; if (!good.length || Object.keys(all).length > 6000) return false;
  await save(env, 'spines', JSON.stringify(all)); return true;
}
/** False when it isn't a picture, or is too big for one database row. */
export async function savePicture(env, n, data) {
  if (typeof data !== 'string' || data.length > 1400000 || !PICTURE.test(data)) return false;
  await save(env, `cave-pic-${n}`, data); return true;
}
export async function readPicture(env, n) {
  const [, type, text] = PICTURE.exec((await load(env, `cave-pic-${n}`)) ?? '') ?? [];
  return type ? { type, bytes: Uint8Array.from(atob(text), c => c.charCodeAt(0)) } : null;
}
