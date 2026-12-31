// Metacritic scores that RAWG and Steam don't have. RAWG has few for games since 2022, and Steam only shows one when the
// publisher links it. Wikipedia's review tables list Metacritic's score for each console, so blanks are filled from there.
// A score that's already there is never changed.
import { similarity } from './match.js';

const WIKI = 'https://en.wikipedia.org/w/api.php', DAY = 864e5;
const CODES = { Xbox: ['XSXS', 'XBXS', 'XSX', 'XBSX', 'XONE', 'XBO', 'X360', 'XBOX'], PlayStation: ['PS5', 'PS4', 'PS3', 'PS2', 'PS1', 'PS'], 'Nintendo Switch': ['NS2', 'NS'], PC: ['PC', 'WIN'] };
async function wiki(params) {
  const r = await fetch(`${WIKI}?${new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params })}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'GameLog/1.0 (personal game log; https://github.com/quinnjohnson1997/game-log-template)' } });
  if (!r.ok) throw new Error(`en.wikipedia.org answered ${r.status}`); return r.json();
}
const plain = t => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<(ref|sup|style)\b[^>]*\/>/gi, '').replace(/<(ref|sup|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|#160);/g, ' ').replace(/'{2,}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
/** "(PC) 83/100 (PS5) 83/100" or "PC: 85/100 PS4: 82/100" or "76/100", as { PC: 83, PS5: 83 } or { '': 76 }. Special editions are left out. */
export function readScores(text) {
  const out = {}, clean = plain(text);
  for (const m of clean.matchAll(/(?:^|[^\d/.])(\d{1,3})\s*\/\s*100\b/g)) {
    const before = clean.slice(clean.lastIndexOf('/100', m.index) < 0 ? 0 : clean.lastIndexOf('/100', m.index) + 4, m.index + 1), codes = before.match(/\b[A-Z][A-Z0-9]{1,5}\b/g) ?? [], n = Number(m[1]);
    if (n < 1 || n > 100 || /edition|remaster|remake|dlc|expansion/i.test(before)) continue;
    for (const c of codes.length ? codes : ['']) out[c] ??= n;
  }
  return out;
}
/** The score for the console you played on, then PC, then whichever is listed first. */
export function pickScore(scores, platform) {
  for (const c of [...(CODES[platform] ?? []), 'PC', '']) if (scores[c] != null) return scores[c];
  return Object.values(scores)[0] ?? null;
}
/** The MC line of the review table, up to the next line that starts a new field. */
const mcLine = text => /\{\{\s*(?:Video game reviews|VG reviews|Video game multiple reviews)\b[\s\S]*?\|\s*MC\s*=([\s\S]*?)(?=\n\s*\||\n\s*\}\})/i.exec(text)?.[1] ?? null;
const yearsOf = text => (/\|\s*released?\s*=([\s\S]*?)(?=\n\s*\|\s*\w+\s*=|\n\s*\}\})/i.exec(text)?.[1].match(/\b(19|20)\d\d\b/g) ?? []).map(Number);

export async function metascore({ title, lookup, rawg_slug, released, platform }) {
  const names = [...new Set([lookup, title, title.replace(/\s*\([^)]*\)\s*$/, ''), rawg_slug?.replaceAll('-', ' ')].filter(Boolean))], year = Number(released?.slice(0, 4)) || null;
  const found = (await wiki({ action: 'query', list: 'search', srsearch: `${lookup || title.replace(/\s*\([^)]*\)\s*$/, '')} video game`, srlimit: '6', srprop: '' })).query?.search ?? [];
  const near = found.map(p => ({ page: p.title, name: p.title.replace(/\s*\([^)]*(game|series|remake|remaster)[^)]*\)$/i, ''), year: Number(/\((\d{4})\b/.exec(p.title)?.[1]) || null }))
    .filter(p => names.some(n => similarity(n, p.name) === 1)).sort((a, b) => (year && b.year === year) - (year && a.year === year));
  for (const { page } of near.slice(0, 2)) {
    const text = (await wiki({ action: 'parse', page, prop: 'wikitext' })).parse?.wikitext ?? ''; if (!/\{\{\s*Infobox video game/i.test(text)) continue;
    const years = yearsOf(text); if (year && years.length && (year < Math.min(...years) - 2 || year > Math.max(...years) + 2)) continue; // an older or newer game of the same name
    let scores = readScores(mcLine(text) ?? '');
    if (!Object.keys(scores).length && /Video game reviews|Video game review score/i.test(text)) { // the page takes its score from Wikidata, so read the finished table
      const html = (await wiki({ action: 'parse', page, prop: 'text', disablelimitreport: '1' })).parse?.text ?? '', at = html.search(/>\s*Metacritic\s*<\/a>\s*<\/t[dh]>/); if (at > 0) scores = readScores(html.slice(at, html.indexOf('</tr>', at)));
    }
    const score = pickScore(scores, platform); if (score != null) return score;
  }
  return null;
}

const DUE = `metacritic IS NULL AND match_state = 'matched' AND (released IS NULL OR released <= date('now'))
  AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'score-' || entries.id AND CAST(value AS INTEGER) > ?)`;
/** A few a minute. One with no score yet is tried again after a month. Returns the scores found, by entry id. */
export async function fillScores(env, most = 4) {
  const got = {}, { results } = await env.DB.prepare(`SELECT * FROM entries WHERE ${DUE} ORDER BY status = 'backlog' DESC, COALESCE(started, finished) DESC, id LIMIT ?`).bind(Date.now() - 30 * DAY, most).all();
  if (results.length) env.busy?.();
  for (const e of results) {
    let n; try { n = await metascore(e); } catch (err) { console.error('score failed', e.title, err?.message); if (!/answered (400|404)/.test(err?.message)) return got; n = null; }
    if (n != null) { await env.DB.prepare("UPDATE entries SET metacritic = ?, updated_at = datetime('now') WHERE id = ? AND metacritic IS NULL").bind(n, e.id).run(); got[e.id] = n; }
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(`score-${e.id}`, String(Date.now())).run();
  }
  return got;
}
export const scoresLeft = async env => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM entries WHERE ${DUE}`).bind(Date.now() - 30 * DAY).first()).n;
