// One password, one signed cookie. No accounts.
const enc = new TextEncoder();
const DAYS = 90;
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(`game-log:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
async function same(secret, a, b) { // compare signatures, so timing says nothing about the text
  const [x, y] = await Promise.all([sign(secret, a), sign(secret, b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
const cookie = (value, age, secure) => `gl=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
const isSecure = req => new URL(req.url).protocol === 'https:';

export async function signedIn(req, env) {
  if (!env.APP_PASSWORD) return false;
  const [, expires, mac] = /(?:^|;\s*)gl=(\d+)\.([0-9a-f]{64})/.exec(req.headers.get('cookie') ?? '') ?? [];
  return !!expires && Number(expires) > Date.now() && same(env.APP_PASSWORD, mac, await sign(env.APP_PASSWORD, expires));
}

export async function login(req, env, password) {
  if (!env.APP_PASSWORD) return { status: 503, error: 'No password is set on the server yet. See “If something’s off” in the README.' };
  const ip = req.headers.get('cf-connecting-ip') ?? 'local', now = Date.now();
  await env.DB.prepare('DELETE FROM login_failures WHERE at < ?').bind(now - 15 * 60e3).run();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ?').bind(ip).first();
  if (n >= 8) return { status: 429, error: 'Too many tries. Wait 15 minutes.' };
  if (typeof password !== 'string' || !(await same(env.APP_PASSWORD, password.trim(), env.APP_PASSWORD))) {
    await env.DB.prepare('INSERT INTO login_failures (ip, at) VALUES (?, ?)').bind(ip, now).run();
    return { status: 401, error: 'That password didn’t match.' };
  }
  const expires = String(now + DAYS * 864e5);
  return { status: 200, cookie: cookie(`${expires}.${await sign(env.APP_PASSWORD, expires)}`, DAYS * 86400, isSecure(req)) };
}
export const logoutCookie = req => cookie('', 0, isSecure(req));
