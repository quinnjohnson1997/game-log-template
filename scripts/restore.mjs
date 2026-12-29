// Turns a backup into SQL that puts the log back:  node scripts/restore.mjs game-log.json > restore.sql
// Then:  npx wrangler d1 execute game-log --remote --file restore.sql   (this replaces everything in the log)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const value = v => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
export const toSql = rows => ['DELETE FROM entries;', ...rows.map(r => `INSERT INTO entries (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map(value).join(', ')});`)];
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(toSql(JSON.parse(readFileSync(process.argv[2], 'utf8'))).join('\n'));
