// A fake Supabase for recording, so the walkthrough can be captured from a local
// build without touching the real database. Reads are answered from seed.json
// (made by seed.py); writes are accepted in memory and never leave the browser.
import fs from 'fs';

const JWT = (email) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'u-' + email, email, role: 'authenticated', aud: 'authenticated', exp }) + '.sig';
};

export function makeMock(seedPath) {
  const db = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  let version = 1;
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  const filter = (rows, params) => rows.filter((r) => [...params].every(([k, v]) => {
    if (k === 'select' || k === 'order' || k === 'limit') return true;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'eq') return String(r[k]) === val;
    if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(String(r[k]));
    return true;
  }));
  return async (route) => {
    const req = route.request(); const u = new URL(req.url()); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.pathname.endsWith('/auth/v1/token')) {
      const { email } = req.postDataJSON();
      const user = { id: 'u-' + email, aud: 'authenticated', role: 'authenticated', email, user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() };
      return json(route, { access_token: JWT(email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user });
    }
    if (u.pathname.endsWith('/auth/v1/logout')) return json(route, {}, 204);
    if (u.pathname.includes('/auth/v1/user')) return json(route, { id: 'u', email: '' });
    const rest = u.pathname.match(/\/rest\/v1\/(rpc\/)?([\w-]+)$/);
    if (!rest) return json(route, { message: 'mock: unknown ' + u.pathname }, 404);
    const [, rpc, name] = rest;
    if (rpc) {
      if (name === 'save_event') { version += 1; return json(route, version); }
      return json(route, null);
    }
    const rows = db[name] || [];
    if (m === 'GET') {
      const out = filter(rows, u.searchParams);
      const single = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '');
      if (single) return out.length ? json(route, out[0]) : json(route, { code: 'PGRST116', message: 'no rows' }, 406);
      return json(route, out);
    }
    return json(route, []); // writes: accepted, never persisted
  };
}
