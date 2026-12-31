// Reading someone's list of games: any CSV, whatever its columns are called. No screens in here, so it can be tested on its own.

/* ---------- The file ---------- */
/** Text from a file, in whichever encoding the spreadsheet saved it. */
export function decode(buffer) {
  const b = new Uint8Array(buffer); if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('That’s an Excel or Numbers file. Open it, export or save it as CSV, then choose that file here.');
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.slice(0, 2000).includes(0)) throw new Error('That doesn’t look like a CSV. Export your list as CSV and try again.');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
function split(text, by) {
  const rows = []; let row = [], cell = '', quoted = false, fresh = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; continue; }
    if (c === '"' && fresh) { quoted = true; fresh = false; } else if (c === by) { row.push(cell); cell = ''; fresh = true; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; fresh = true; } else { cell += c; if (c !== ' ') fresh = false; }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); } return rows;
}
/** Rows and columns from pasted or uploaded text. */
export function parse(text) {
  text = text.replace(/^\ufeff/, ''); const told = /^sep=(.)\r?\n/i.exec(text); if (told) text = text.slice(told[0].length); if (!text.trim()) throw new Error('There’s nothing in that list.');
  let best = null; // the separator that gives the most rows the same number of columns
  for (const by of told ? [told[1]] : [',', ';', '\t', '|']) { const rows = split(text.slice(0, 60000), by).filter(r => r.some(c => c.trim())).slice(0, 60), wide = rows.map(r => r.length), often = Math.max(...wide), same = wide.filter(w => w === often).length / rows.length; const score = often > 1 ? often * same ** 2 : 0.5; if (!best || score > best.score + 0.01) best = { by, score }; }
  if (!told && best.by !== ',' && best.score <= 0.5) best.by = '\t'; if (best.score <= 1 && best.score !== 0.5) best = { by: '\t', score: 0 }; // titles with the odd comma in them, not columns
  let rows = split(text, best.score === 0.5 ? '\u0000' : best.by).map(r => r.map(c => c.replace(/\u00a0/g, ' ').trim())).filter(r => r.some(Boolean)); if (!rows.length) throw new Error('There’s nothing in that list.');
  const at = headerRow(rows), wide = Math.max(...rows.map(r => r.length)); let names = at < 0 ? [] : rows[at]; rows = rows.slice(at + 1);
  const columns = Array.from({ length: wide }, (_, i) => ({ name: names[i] || (at < 0 && wide === 1 ? 'Your list' : `Column ${i + 1}`), blank: !names[i], values: rows.map(r => r[i] ?? '') })).filter(c => !c.blank || c.values.some(Boolean));
  return { columns, rows: rows.length, header: at >= 0 };
}

/* ---------- What a column could be ---------- */
export const FIELDS = { // name shown, and the headings it goes by
  title: ['Game name', 'game|games|title|name|game name|game title|video game|gamename'],
  status: ['Status', 'status|state|progress|shelf|list|category|play status|completion status|completion|played status|game status'],
  platform: ['Console', 'platform|platforms|console|consoles|system|systems|device|played on|hardware|store|launcher'],
  rating: ['My rating', 'rating|my rating|score|my score|user rating|user score|personal rating|personal score|stars|grade|your rating|own rating|review score'],
  started: ['Start date', 'start|started|start date|date started|began|begin date|started on|begun|first played|date began|played on date|start day|started playing'],
  finished: ['Finish date', 'end|ended|end date|finish|finished|finish date|date finished|date ended|ended on|completed|completed on|completion date|date completed|completed date|finished on|beaten on|date beaten|beat date|last played|date played'],
  metacritic: ['Metacritic score', 'metacritic|metacritic rating|metacritic score|metascore|mc|mc score|mc rating|meta|critic score|critics|critic rating|critic'],
  hours: ['Hours played', 'hours|hours played|time played|playtime|play time|hrs|time spent|total hours|time|playtime forever|playtime minutes|playtime hours|total playtime|my time|duration'],
  hltb: ['Time to beat', 'time to beat|hltb|howlongtobeat|how long to beat|main story|length|estimated time|avg time|average time|main|game length|estimated hours'],
  genres: ['Genre', 'genre|genres|type|tags|categories'],
  price: ['Price paid', 'price|price paid|cost|paid|amount|purchase price|spent|price cad|cad'],
  notes: ['Notes', 'notes|note|comment|comments|review|thoughts|remarks|description|details'],
  start_year: ['Year started', 'start year|year|year started|year played|played in'],
  completed: ['100%? (yes or no)', '100|100 percent|100 complete|completed 100|platinum|platinumed|mastered|all achievements|perfect|completionist'],
  owned: ['Owned? (yes or no)', 'owned|own|do i own it|purchased|bought|have it|ownership|in collection'],
  gamepass: ['Game Pass? (yes or no)', 'gamepass|game pass|xbox game pass|on game pass|gp|xgp'],
  replay: ['Replay? (yes or no)', 'replay|replayed|replaying|is replay|replays'],
  paused: ['Paused? (yes or no)', 'paused|on hold|is paused'],
  is_finished: ['Finished? (yes or no)', 'beat|beaten|done|cleared|finished it|is finished|finished|completed|complete|finish'],
  is_bounced: ['Dropped? (yes or no)', 'bounced|dropped|abandoned|quit|retired|dnf|gave up'],
  is_playing: ['Playing? (yes or no)', 'playing|currently playing|now playing|in progress'],
  is_backlog: ['Backlog? (yes or no)', 'backlog|to play|want to play|unplayed|wishlist|queue|backlogged'],
  art_url: ['Art link', 'art|art url|cover|cover url|image|image url|artwork|box art|thumbnail'],
  precision: ['Date precision', 'precision'],
};
const plain = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/%/g, ' percent ').replace(/[_\-/.()[\]?:#*]+/g, ' ').replace(/\s+/g, ' ').trim();
const NAMES = Object.fromEntries(Object.entries(FIELDS).map(([k, [, list]]) => [k, new Set(list.split('|'))]));
const named = (field, name) => { const n = plain(name).replace(/ percent\b/g, m => (/^100/.test(plain(name)) ? m : '')).trim(); if (NAMES[field].has(n)) return 1; const words = ` ${n} `; let hit = 0; for (const s of NAMES[field]) if (s.length > 2 && words.includes(` ${s} `)) hit = Math.max(hit, 0.45 + 0.4 * (s.length / n.length)); return hit; };
function headerRow(rows) { // some sheets start with a title or a blank line or two
  let best = -1, most = 0; rows.slice(0, 8).forEach((r, i) => { const known = r.filter(c => c && c.length < 40 && Object.keys(FIELDS).some(f => named(f, c) >= 0.8)).length, share = known / r.filter(Boolean).length; if (known > most && (known >= 2 || share >= 0.5)) { best = i; most = known; } });
  if (best >= 0) return best; const [a, ...rest] = rows, full = a.length > 1 && a.every(Boolean) && a.every(c => c.length < 40 && !DATEISH(c) && !NUMBER.test(c)); // words on top of numbers or dates
  return full && a.some((_, i) => rest.length && rest.filter(r => DATEISH(r[i] ?? '') || NUMBER.test(r[i] ?? '')).length > rest.length * 0.5) ? 0 : -1;
}

/* ---------- Reading values ---------- */
const NUMBER = /^[-+]?\d+([.,]\d+)?$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], month = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const two = n => String(n).padStart(2, '0'), year4 = y => (y < 100 ? y + (y > 79 ? 1900 : 2000) : y);
const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y >= 1970 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? { date: `${y}-${two(m)}-${two(d)}`, precision: 'day' } : null; };
/** { date, precision } or null. order says how to read 05/06/2023: 'dmy' or 'mdy'. */
export function readDate(text, order = 'mdy') {
  const s = String(text ?? '').trim().replace(/^['’]/, '').replace(/^(mon|tues?|wed(nes)?|thur?s?|fri|sat(ur)?|sun)(day)?,?\s+/i, '').replace(/(\d)(st|nd|rd|th)\b/gi, '$1'); let m; if (!s) return null;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s))) return +m[2] && +m[3] ? real(+m[1], +m[2], +m[3]) : +m[2] ? readDate(`${m[1]}-${m[2]}`) : readDate(m[1]);
  if ((m = /^(\d{4})[-/.](\d{1,2})$/.exec(s)) || ((m = /^(\d{1,2})[-/.](\d{4})$/.exec(s)) && (m = [0, m[2], m[1]]))) { const r = real(+m[1], +m[2], 1); return r && { ...r, precision: 'month' }; }
  if ((m = /^(\d{4})$/.exec(s))) return +m[1] >= 1970 && +m[1] <= 2100 ? { date: `${m[1]}-01-01`, precision: 'year' } : null;
  if ((m = /^(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{2}|\d{4})(?:[,\s].*)?$/.exec(s))) { const [a, b, y] = [+m[1], +m[2], year4(+m[3])], dmy = a > 12 || (b <= 12 && order === 'dmy'); return dmy ? real(y, b, a) : real(y, a, b); }
  if ((m = /^([a-z]{3,9})\.?,?\s+(\d{1,2})(?:,\s*|\s+)(\d{4}|'?\d{2})(?:[,\s].*)?$/i.exec(s)) && month(m[1])) return real(year4(+m[3].replace("'", '')), month(m[1]), +m[2]);
  if ((m = /^(\d{1,2})[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4}|'?\d{2})(?:[,\s].*)?$/i.exec(s)) && month(m[2])) return real(year4(+m[3].replace("'", '')), month(m[2]), +m[1]);
  if ((m = /^([a-z]{3,9})\.?,?[\s-]+'?(\d{4}|\d{2})$/i.exec(s)) && month(m[1])) { const r = real(year4(+m[2]), month(m[1]), 1); return r && { ...r, precision: 'month' }; }
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 25569 && +s < 73051) { const t = new Date(Math.round((Math.floor(+s) - 25569) * 864e5)); return real(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); } // a spreadsheet's own day number
  return null;
}
const DATEISH = s => !!readDate(s) && !/^\d{4,5}$/.test(s);
/** Which way round 05/06/2023 is: 'dmy', 'mdy', 'ask' when every date could be either, or null when it doesn't come up. */
export function dateOrder(values) {
  let either = false, dmy = 0, mdy = 0; for (const v of values) { const m = /^(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{2}|\d{4})\b/.exec(v.trim()); if (!m) continue; if (+m[1] > 12) dmy++; else if (+m[2] > 12) mdy++; else if (m[1] !== m[2]) either = true; }
  return dmy || mdy ? (dmy >= mdy ? 'dmy' : 'mdy') : either ? 'ask' : null;
}
const decimal = s => { let t = String(s).replace(/[^\d.,-]/g, ''); if (!/\d/.test(t)) return null; const c = t.lastIndexOf(','), d = t.lastIndexOf('.'); t = c > d ? (/,\d{3}$/.test(t) && !/^0,/.test(t) ? t.replace(/[,.]/g, '') : t.replace(/\./g, '').replace(',', '.')) : t.replace(/,/g, ''); const n = Number(t); return Number.isFinite(n) ? n : null; };
/** Hours out of "12", "12.5h", "12h 30m", "45 mins", "12:30:00". */
export function readHours(text, minutes) {
  const s = String(text ?? '').trim().toLowerCase(); let m; if (!s || /^[-–—]+$/.test(s)) return null; const keep = n => (n >= 0 && n <= 50000 ? Math.round(n * 100) / 100 : null);
  if ((m = /^(\d+):(\d{2})(?::\d{2})?$/.exec(s))) return keep(+m[1] + m[2] / 60);
  if ((m = /^(?:(\d+(?:[.,]\d+)?)\s*(?:h|hrs?|hours?)\.?)?\s*,?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:m|mins?|minutes?)\.?)?(?:\s*\d+\s*s\w*)?$/.exec(s)) && (m[1] || m[2])) return keep(Number((m[1] ?? '0').replace(',', '.')) + Number((m[2] ?? '0').replace(',', '.')) / 60);
  const n = decimal(s.replace(/½/, '.5')); return n == null || /^[a-z]/.test(s) ? null : keep(minutes ? n / 60 : n);
}
const LETTERS = { 'a+': 10, a: 9.5, 'a-': 9, 'b+': 8.5, b: 8, 'b-': 7.5, 'c+': 7, c: 6.5, 'c-': 6, 'd+': 5.5, d: 5, 'd-': 4.5, e: 4, f: 3 };
const rawScore = v => { const s = String(v).trim().toLowerCase(); let m; if ((m = /^(\d+(?:[.,]\d+)?)\s*(?:\/|out of|of)\s*(\d+)/.exec(s))) return { n: +m[1].replace(',', '.'), of: +m[2] }; if (/^[★⭐*☆½✭️\s]+$/u.test(s) && /[★⭐*✭½]/u.test(s)) return { n: (s.match(/[★⭐*✭]/gu) ?? []).length + (s.includes('½') ? 0.5 : 0), of: 5 }; if (s in LETTERS) return { n: LETTERS[s], of: 10 }; if ((m = /^(\d+(?:[.,]\d+)?)\s*(%|stars?)?$/.exec(s))) return { n: +m[1].replace(',', '.'), of: m[2] === '%' ? 100 : m[2] ? 5 : null }; return null; };
/** What the ratings are out of: a number, whether that's certain, and whether 0 looks like "no rating". */
export function ratingScale(values) {
  const got = values.map(rawScore).filter(Boolean), open = got.filter(g => !g.of), top = Math.max(0, ...open.map(g => g.n)), noughts = got.filter(g => g.n === 0).length;
  return { of: !open.length ? 10 : top <= 5 ? 5 : top <= 10 ? 10 : top <= 20 ? 20 : 100, sure: !open.length || (top > 5 && top <= 10) || top > 20, asks: open.length > 0, noughts };
}
export function readRating(text, of = 10, noughts = true) { const g = rawScore(text ?? ''); if (!g || (noughts && g.n === 0)) return null; const n = (g.n / (g.of || of)) * 10; return n < 0 || n > 10 ? null : Math.round(n * 10) / 10; }
const YES = /^(y|yes|true|1|x|✓|✔|☑|✅|t|yep|yeah|done|on|finished|beaten|completed|complete|owned|digital|physical|game ?pass|replay|platinum(ed)?|100 ?%?)$/i, NO = /^(n|no|false|0|-|–|—|✗|✘|☐|❌|f|nope|off|not?|none|n\/?a|\d{1,2}(\.\d+)? ?%|)$/i;
export const readFlag = v => { const s = String(v ?? '').trim().replace(/\ufe0f/g, ''); return NO.test(s) ? 0 : YES.test(s) ? 1 : null; };

/* ---------- Where a status goes ---------- */
export const PLACES = { finished: 'Finished', full: 'Finished 100%', playing: 'Playing', bounced: 'Bounced', ongoing: 'Ongoing', paused: 'Paused', played: 'Played', backlog: 'Backlog', wishlist: 'Backlog, not owned' };
const WORDS = {
  full: '100 percent|100|platinum|platinumed|mastered|completionist|fully completed|perfected|100 percent completed|completed 100 percent|100 percent complete|plat',
  finished: 'finished|finish|beat|beaten|completed|complete|done|cleared|won|main story|story completed|credits rolled|rolled credits|main story completed|main|f|c',
  bounced: 'bounced|dropped|drop|abandoned|quit|retired|dnf|gave up|did not finish|didn t finish|stopped|unfinished|never finished|not for me|shelved indefinitely|incomplete|deleted|refunded|bounced off|d',
  ongoing: 'ongoing|endless|live service|live|multiplayer|on going|no ending|infinite|continuous|forever|online',
  paused: 'paused|on hold|hold|shelved|on pause|taking a break|suspended|pause|come back to',
  playing: 'still going|still playing|going|playing|currently playing|in progress|current|now playing|started|active|playing now|now|reading|p',
  wishlist: 'wishlist|wish list|wishlisted|want|want to buy|to buy|interested|wanted',
  backlog: 'backlog|unplayed|not started|to play|want to play|planned|plan to play|planning|todo|to do|queue|queued|up next|unstarted|not played|not yet|next|pending|b|yet to play|haven t started|new|untouched|never played|playing next|tbp',
  played: 'played|tried|sampled|dabbled|finished ish|have played|yes',
};
const PLACE_OF = new Map(Object.entries(WORDS).flatMap(([k, l]) => l.split('|').map(w => [w, k])));
/** One of PLACES, or null when a word isn't known. */
export function placeOf(text) {
  const s = plain(String(text).replace(/['’]/g, ' ').replace(/[^\p{L}\p{N}\s%/_\-.()]/gu, '')); if (!s) return null; if (PLACE_OF.has(s)) return PLACE_OF.get(s); if (/\b100\b/.test(s) || /platinum/.test(s)) return 'full'; if (/^(not|never|didn|un)/.test(s) && /start|play/.test(s)) return 'backlog'; if (/(not|never|didn t|un)\b.*(finish|complet|beat)/.test(s)) return 'bounced';
  let best = null, long = 0; for (const [w, k] of PLACE_OF) if (w.length > 3 && w.length > long && ` ${s} `.includes(` ${w} `)) { best = k; long = w.length; } return best;
}

/* ---------- Consoles ---------- */
const MAKERS = [['Xbox', /x ?box|^x1|^xsx|^xss|^xb|series [xs]\b|^360$|game ?pass/i], ['PlayStation', /play ?station|^ps ?(\d|one|vita|p\b|n\b|$|vr)|^vita$|^psx$|dual ?shock/i], ['Nintendo Switch', /switch|^ns2?$|^nsw$|^nx$/i], ['PC', /^pc\b|\bpc$|steam|windows|epic|^gog|itch|battle ?net|^mac|linux|ubisoft|^ea (app|play)|origin|computer|laptop|desktop/i]];
/** The console it belongs to, or null for one the app doesn't have a colour for, such as Wii. */
export const consoleOf = text => { for (const part of [text, ...String(text).split(/[,/;&+|]| and /)]) { const s = part.trim(); if (!s) continue; for (const [k, re] of MAKERS) if (re.test(s)) return k; } return null; };

/* ---------- Guessing the columns ---------- */
const share = (list, f) => (list.length ? list.filter(f).length / list.length : 0);
/** { field, sure } for each column, in order. field is '' when it has no obvious place. */
export function guess(columns) {
  const look = columns.map(({ values }) => {
    const v = values.filter(x => x && !/^[-–—]+$|^n\/?a$/i.test(x)), kinds = new Set(v.map(x => x.toLowerCase())), nums = v.filter(x => NUMBER.test(x)).map(x => +x.replace(',', '.'));
    return { v, n: v.length, distinct: kinds.size, dates: share(v, DATEISH), years: share(v, x => /^(19[89]|20\d)\d$/.test(x)), num: nums.length / (v.length || 1), top: Math.max(0, ...nums), flags: share(v, x => readFlag(x) != null), score: share(v, rawScore), places: share(v, x => placeOf(x) != null), consoles: share(v, x => consoleOf(x) != null), long: v.reduce((a, x) => a + x.length, 0) / (v.length || 1), links: share(v, x => /^https?:/.test(x)), money: share(v, x => /^[$€£]|[$€£]$|\d\s?(cad|usd)$/i.test(x)) };
  });
  const fits = (f, l) => { // 0 when what's in the column can't be this, whatever the heading says
    if (!l.n) return 0.6;
    switch (f) {
      case 'title': return l.num > 0.6 || l.dates > 0.5 || l.links > 0.5 || (l.n > 8 && l.distinct < l.n * 0.3) ? 0 : 1;
      case 'status': return l.num > 0.5 || l.dates > 0.3 || l.distinct > Math.max(14, l.n * 0.5 + 3) ? 0 : 0.5 + l.places / 2;
      case 'platform': return l.num > 0.8 || l.dates > 0.5 ? 0 : 0.6 + l.consoles * 0.4;
      case 'started': case 'finished': return l.dates + l.years > 0.4 || share(l.v, x => !!readDate(x)) > 0.4 ? 1 : 0;
      case 'start_year': return l.years > 0.6 ? 1 : 0;
      case 'rating': return l.score > 0.5 ? (l.top > 10 && l.top <= 100 ? 0.9 : l.top > 100 ? 0 : 1) : 0;
      case 'metacritic': return l.num > 0.5 && l.top <= 100 ? (l.top > 10 ? 1 : 0.5) : 0;
      case 'hours': case 'hltb': return share(l.v, x => readHours(x) != null) > 0.5 ? 1 : 0;
      case 'price': return share(l.v, x => /\d/.test(x) || /free/i.test(x)) > 0.5 && l.dates < 0.3 ? 1 : 0;
      case 'genres': case 'notes': return l.num > 0.8 || l.dates > 0.6 ? 0 : 1;
      case 'art_url': return l.links > 0.6 ? 1 : 0;
      case 'precision': return share(l.v, x => /^(day|month|year)$/.test(x)) > 0.9 ? 1 : 0;
      default: return l.flags > 0.8 ? 1 : 0;
    }
  };
  const options = []; columns.forEach((c, i) => { for (const f of Object.keys(FIELDS)) { const by = c.blank ? 0 : named(f, c.name), ok = fits(f, look[i]); if (by && ok) options.push({ i, f, s: by * ok }); } });
  const out = columns.map(() => ({ field: '', sure: false })), used = new Set(), take = (i, f, sure) => { out[i] = { field: f, sure }; used.add(f); };
  for (const o of options.sort((a, b) => b.s - a.s || a.i - b.i)) if (!out[o.i].field && !used.has(o.f)) take(o.i, o.f, o.s >= 0.7);
  const own = columns.findIndex(c => c.name === 'completed'); if (own >= 0 && ['start_year', 'precision', 'gamepass'].every(n => columns.some(c => c.name === n))) take(own, 'completed', true); // Game Log's own download: here it means 100%
  // headings that said nothing: go by what's inside
  const free = f => !used.has(f), each = (f, test) => { if (free(f)) { const i = look.findIndex((l, i) => !out[i].field && l.n && test(l, i)); if (i >= 0) take(i, f, false); } };
  each('title', l => l.num < 0.3 && l.dates < 0.3 && l.links < 0.3 && l.long > 3 && l.long < 70 && l.distinct > l.n * 0.6 && l.places < 0.7); each('status', l => l.places > 0.8 && l.distinct <= 14 && l.num < 0.5); each('platform', l => l.consoles > 0.7 && l.distinct < 30);
  each('started', (l, i) => columns[i].blank && l.dates > 0.7); each('finished', (l, i) => columns[i].blank && l.dates > 0.7); each('metacritic', (l, i) => columns[i].blank && l.num > 0.8 && l.top > 20 && l.top <= 100); each('rating', (l, i) => columns[i].blank && l.score > 0.8 && l.top <= 10); each('price', l => l.money > 0.6); each('art_url', l => l.links > 0.8 && share(l.v, x => /\.(jpe?g|png|webp)/i.test(x)) > 0.8);
  // two score columns: the one that goes past 10 is the critics'
  const r = out.findIndex(o => o.field === 'rating'), other = columns.findIndex((c, i) => !out[i].field && look[i].num > 0.6 && /score|rating/i.test(c.name)); if (r >= 0 && other >= 0) { if (look[other].top <= 10 && look[r].top > 10 && free('metacritic')) { out[r] = { field: 'metacritic', sure: false }; out[other] = { field: 'rating', sure: false }; } else if (look[other].top > 10 && look[r].top <= 10 && free('metacritic')) out[other] = { field: 'metacritic', sure: false }; }
  return out;
}

/* ---------- Turning rows into games ---------- */
/** Every different value in a column with how many times it comes up, most common first. */
export const tallyOf = values => { const m = new Map(); for (const v of values) if (v) { const k = v.toLowerCase(), t = m.get(k); if (t) t.n++; else m.set(k, { text: v, n: 1 }); } return [...m.values()].sort((a, b) => b.n - a.n || a.text.localeCompare(b.text)); };
const SPLIT = /\s*[,;/|]\s*/, link = v => (/^https:\/\/[^\s"'<>]+$/.test(v) ? v : null);
/** plan: { fields: [field per column], places: {word: place}, consoles: {word: console or ''}, console, of, noughts, order }.
    Returns { games, problems, blank, twice }. A game's place is null when nothing in its row says where it goes. */
export function build({ columns, rows }, plan) {
  const col = Object.fromEntries(plan.fields.map((f, i) => [f, i]).filter(([f]) => f && f !== 'notes')), noteCols = plan.fields.flatMap((f, i) => (f === 'notes' ? [i] : [])), games = [], problems = {}, seen = new Set(); let blank = 0, twice = 0;
  const bad = (f, v, title) => { (problems[f] ??= []).push({ value: v, title }); return null; }, minutes = i => i != null && (i === col.hours && plan.minutes != null ? !!plan.minutes : /min(ute)?s?\b|_min|forever/i.test(columns[i].name));
  for (let r = 0; r < rows; r++) {
    const at = f => (col[f] == null ? '' : columns[col[f]].values[r].replace(/^'(?=[=+\-@])/, '')), title = at('title').slice(0, 200).trim(); if (!title) { blank++; continue; }
    const key = JSON.stringify(columns.map(c => c.values[r].toLowerCase())); if (seen.has(key)) { twice++; continue; } seen.add(key);
    const g = { title }, num = (f, read, max) => { const v = at(f); if (!v || /^([-–—?]+|n\/?a|tbd|tba|none|null)$/i.test(v)) return; const n = read(v); if (n == null || n > max) bad(f, v, title); else g[f] = n; };
    if (col.rating != null && at('rating') && !/^([-–—?]+|n\/?a|none|null)$/i.test(at('rating'))) { const n = readRating(at('rating'), plan.of, plan.noughts); if (n != null) g.rating = n; else if (!(plan.noughts && /^0+([.,]0+)?($|\/)/.test(at('rating')))) bad('rating', at('rating'), title); }
    num('metacritic', v => { const n = decimal(v); return n ? Math.round(n) : n === 0 ? undefined : null; }, 100); if (g.metacritic === undefined) delete g.metacritic;
    num('hours', v => readHours(v, minutes(col.hours)), 50000); num('hltb', v => readHours(v, minutes(col.hltb)), 5000); num('price', v => (/free/i.test(v) ? 0 : decimal(v)), 10000);
    const day = f => { const v = at(f); if (!v || /^([-–—?]+|n\/?a|tbd|tba|none|null|never|unknown)$/i.test(v)) return null; return readDate(v, plan.order) ?? bad(f, v, title); };
    const s = day('started'), e = day('finished'), y = /^(19[89]|20\d)\d$/.exec(at('start_year')); let precision = 'day';
    if (s && s.precision !== 'year') { g.started = s.date; precision = s.precision; } else if (s) g.start_year = s.date.slice(0, 4); else if (y) g.start_year = y[0];
    if (e && (e.precision === 'day' || (e.precision === 'month' && (!g.started || precision === 'month')))) { g.finished = e.date; if (e.precision === 'month') precision = 'month'; } else if (e && !g.started && !g.start_year) { if (e.precision === 'year') g.start_year = e.date.slice(0, 4); } // a year alone puts it on that year's shelf
    if (col.precision != null && /^(month|year)$/.test(at('precision'))) precision = at('precision'); if (precision !== 'day') g.precision = precision;
    if (col.genres != null) { const l = [...new Set(at('genres').split(SPLIT).map(x => x.trim()).filter(x => x && x.length <= 40))].slice(0, 20); if (l.length) g.genres = l; }
    const said = noteCols.map(i => [columns[i].name, columns[i].values[r]]).filter(([, v]) => v), notes = said.map(([n, v]) => (noteCols.length > 1 ? `${n}: ${v}` : v)).join('\n'); if (notes) g.notes = notes.slice(0, 20000);
    if (link(at('art_url'))) g.art_url = at('art_url');
    const system = at('platform'); if (system) { const k = system.toLowerCase(), to = k in (plan.consoles ?? {}) ? plan.consoles[k] : consoleOf(system) ?? system; if (to) g.platform = to.slice(0, 30); } else if (plan.console) g.platform = plan.console;
    const yes = f => col[f] != null && readFlag(at(f)) === 1; if (yes('completed')) g.completed = 1; if (yes('gamepass') || (system && /game ?pass/i.test(system))) g.gamepass = 1; if (yes('replay')) g.replay = 1; if (col.owned != null && at('owned') && readFlag(at('owned')) === 0) g.owned = 0;
    const word = at('status'), k = word.toLowerCase(); let place = word ? (k in (plan.places ?? {}) ? plan.places[k] : placeOf(word)) : null; if (!place) place = yes('is_playing') ? 'playing' : yes('is_bounced') ? 'bounced' : yes('is_finished') ? 'finished' : yes('is_backlog') ? 'backlog' : null; if (!place && g.completed) place = 'full';
    if (place === 'ongoing' && yes('paused')) place = 'paused'; g.place = place || null; g.row = r; games.push(g);
  }
  return { games, problems, blank, twice };
}
/** Where a game most likely goes, from its dates, hours and rating. */
export const hint = g => (g.finished ? 'finished' : g.started || g.start_year || g.rating != null || g.hours ? 'played' : 'backlog');
/** The fields the server stores. */
export function toEntry({ place, row, ...g }) {
  const status = { full: 'finished', paused: 'ongoing', wishlist: 'backlog' }[place] ?? place, out = { ...g, status }; if (place === 'full') out.completed = 1; if (place === 'paused') out.paused = 1; if (place === 'wishlist') out.owned = 0;
  if (status === 'backlog') for (const k of ['started', 'finished', 'start_year', 'precision', 'rating', 'completed']) delete out[k]; if (['playing', 'ongoing'].includes(status)) delete out.finished; return out;
}
