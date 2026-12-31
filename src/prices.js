// Steam's regular price for backlog games, sales ignored, for working out cost per hour. Checked weekly.
// Kept apart from the price you paid, in one settings row: { entry id: { app, cents, at } }.
import { listPrices } from './providers.js';

const read = async env => JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key = 'prices'").first())?.value ?? '{}');
export async function prices(env) {
  return Object.fromEntries(Object.entries(await read(env)).filter(([, p]) => p.cents != null).map(([id, p]) => [id, p.cents / 100]));
}
export async function fillPrices(env) {
  const { results } = await env.DB.prepare("SELECT id, steam_id FROM entries WHERE status = 'backlog' AND steam_id IS NOT NULL").all(), kept = await read(env), old = Date.now() - 7 * 864e5;
  const due = results.filter(e => kept[e.id]?.app !== e.steam_id || kept[e.id].at < old).slice(0, 40); if (!due.length) return; env.busy?.();
  const found = await listPrices(due.map(e => e.steam_id)), next = {};
  for (const e of results) if (kept[e.id]) next[e.id] = kept[e.id]; // games that left the backlog drop out
  for (const e of due) next[e.id] = { app: e.steam_id, cents: found.get(Number(e.steam_id)) ?? null, at: Date.now() };
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('prices', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(next)).run();
}
