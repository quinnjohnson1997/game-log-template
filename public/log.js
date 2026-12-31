// Loads the log, keeping a copy on this device. The server is asked "has anything changed?" first, which costs it a couple of reads
// instead of the whole log, and if it can't answer, the copy is still here to look at. Signing out removes it.
window.gameLogCopy = (() => {
  const KEY = 'gl-log', read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
  const clear = () => { try { localStorage.removeItem(KEY); } catch {} };
  async function load(path = '/api/entries') {
    const kept = read(); let res;
    try { res = await fetch(path, { cache: 'no-store', headers: kept ? { 'if-none-match': kept.tag } : {} }); } catch { throw Object.assign(new Error('You’re offline.'), { kept: kept?.data }); }
    if (res.status === 304 && kept) return kept.data;
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { clear(); throw Object.assign(new Error(data.error ?? 'Sign in first.'), { status: 401 }); }
    if (!res.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong. Try again.'), { status: res.status, kept: kept?.data });
    const tag = res.headers.get('etag'); if (tag) try { localStorage.setItem(KEY, JSON.stringify({ tag, data })); } catch { clear(); } // too big for this browser: go without
    return data;
  }
  return { load, clear, kept: () => read()?.data ?? null };
})();
