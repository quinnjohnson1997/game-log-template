// Decides whether a search result is really the game you typed.
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', xiii: '13', xv: '15', xvi: '16' };
const FILLER = new Set(['the', 'a', 'of', 'and']);

export function tokens(name) {
  return name.replace(/[™®©]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/&/g, ' and ').replace(/\((19|20)\d\d\)/g, ' ')
    .split(/[^a-z0-9]+/).filter(Boolean).map(t => ROMAN[t] ?? t);
}

/** 0 to 1. A different sequel number can never be a confident match. */
export function similarity(a, b) {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return 0;
  if (x.join('') === y.join('')) return 1;
  const words = list => { const kept = list.filter(t => !FILLER.has(t)); return new Set(kept.length ? kept : list); };
  const s = words(x), t = words(y);
  const shared = [...s].filter(w => t.has(w)).length;
  const score = (2 * shared) / (s.size + t.size);
  const numbers = list => [...list].filter(w => /^\d+$/.test(w)).sort().join();
  return numbers(s) === numbers(t) ? score : Math.min(score, 0.5);
}

/** Two release dates that could be the same game. A remake can share its name with the original, so a gap of years means a different one. */
export const sameEra = (a, b) => !a || !b || Math.abs(Date.parse(a) - Date.parse(b)) < 730 * 864e5;
export const comingUp = e => !!e.released && e.released > new Date().toISOString().slice(0, 10);

export const CONFIDENT = 0.81; // just over the score of "Picross S Climax" against "Picross S"

/** Best candidate first. `before` (YYYY-MM-DD) rules out remakes released after you played. */
export function rank(query, candidates, before) {
  return candidates
    .map((c, i) => ({ ...c, score: similarity(query, c.name), i }))
    .sort((a, b) => {
      const late = c => (before && c.released && c.released.slice(0, 7) > before.slice(0, 7) ? 1 : 0);
      return b.score - a.score || late(a) - late(b) || (b.released ?? '').localeCompare(a.released ?? '') || a.i - b.i;
    })
    .map(({ i, ...c }) => c);
}
