// First run: build the tables. One batch, so it either all lands or none of it does.
import schema from '../migrations/schema.sql';

let ready = false;
const built = async env => !!(await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entries'").first());

export async function ensureSetup(env) {
  if (ready) return;
  if (!(await built(env))) {
    try { await env.DB.batch(schema.split(/^-- next$/m).map(sql => env.DB.prepare(sql))); }
    catch (e) { if (!(await built(env))) throw e; } // another request got there first
  }
  ready = true;
}
export const forgetSetup = () => { ready = false; }; // for tests
