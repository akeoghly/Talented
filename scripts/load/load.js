// Load test (ROADMAP C4). Run it with scripts/load/run.sh; results and the traffic model are in docs/LOAD.md.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
const T = JSON.parse(open('/load/.tmp/tokens.json'));
const API = 'http://127.0.0.1:4200';
const limited = new Counter('rate_limited'); const failed = new Counter('server_errors');
const N = Number(__ENV.USERS || 500);
export const options = {
  scenarios: {
    app: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '10s', target: N }, { duration: __ENV.HOLD || '45s', target: N }], gracefulRampDown: '5s', gracefulStop: '5s', exec: 'person' },
    visitors: { executor: 'constant-arrival-rate', rate: 5, timeUnit: '1s', duration: '50s', preAllocatedVUs: 20, exec: 'visitor' },
    signins: { executor: 'constant-arrival-rate', rate: 100, timeUnit: '1m', duration: '50s', preAllocatedVUs: 10, exec: 'signin' },
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  thresholds: { server_errors: ['count==0'], rate_limited: ['count==0'], http_req_duration: ['p(95)<800'] },
};
// Everyone comes from five addresses, as customers of phone networks do.
const ipOf = (n) => `198.51.100.${n % 5 + 1}`;
function call(method, path, body, token, n, name) {
  const headers = { 'x-forwarded-for': ipOf(n) }; if (token) headers.authorization = `Bearer ${token}`; if (body) headers['content-type'] = 'application/json';
  const r = http.request(method, API + path, body ? JSON.stringify(body) : null, { headers, tags: { name: name || path }, timeout: '20s' });
  if (r.status === 429) limited.add(1); if (r.status >= 500 || r.status === 0) failed.add(1);
  check(r, { ok: (x) => x.status < 400 });
  return r.status < 300 ? r.json() : null;
}
const pause = () => sleep(5 + Math.random() * 10);
export function person() {
  const all = [['talent', T.talent], ['agency', T.agency], ['company', T.company]];
  const k = __VU % 100 < 88 ? 0 : __VU % 100 < 94 ? 1 : 2; const [role, list] = all[k]; const me = list[__VU % list.length]; const n = __VU;
  const g = (p, name) => call('GET', p, null, me.t, n, name);
  g('/me'); const threads = g('/threads') || []; pause();
  if (role === 'talent') { const c = g('/castings?filter=all') || []; pause(); if (c.length) g(`/castings/${c[n % c.length].id}`, '/castings/:id'); pause(); g('/me/applications'); g('/threads'); }
  if (role === 'agency') { g('/agency/today'); pause(); g('/agency/roster'); pause(); g('/agency/scout'); g('/threads'); }
  if (role === 'company') { const c = g('/org/castings') || []; pause(); if (c.length) g(`/castings/${c[0].id}/applicants`, '/castings/:id/applicants'); g('/threads'); }
  pause();
  if (threads.length) { const id = threads[n % threads.length].id; g(`/threads/${id}`, '/threads/:id'); if (n % 5 === 0) call('POST', `/threads/${id}/messages`, { body: 'Thank you, that works for me.' }, me.t, n, 'POST message'); }
  pause();
}
export function visitor() { call('GET', '/public/castings', null, null, __ITER % 50 + 10, '/public/castings'); }
export function signin() { const n = __VU * 1000 + __ITER; const headers = {}; const r = http.post(`${API}/auth/code`, JSON.stringify({ email: `new${n}@example.com` }), { headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.${n % 200}.${n % 250 + 1}` }, tags: { name: '/auth/code' } }); if (r.status === 429) limited.add(1); if (r.status >= 500) failed.add(1); check(r, { ok: (x) => x.status === 200 }); }
