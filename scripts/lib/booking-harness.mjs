// Runs the real booking edge functions in Node with synthetic IO only: an in-memory database,
// intercepted Zoom/Square/email calls. Same approach as scripts/test-booking-client-notes.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { webcrypto, createHmac } from 'node:crypto';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require_ = createRequire(root + '/package.json');
const ts = require_('typescript');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
export { assert, createHmac };
export function harness() {
  // booking_maintenance_control: the gate (AGENTS.md) only admits work on an explicit enabled=false row.
  const tables = { booking_maintenance_control: [{ id: true, enabled: false }], bookings: [], contracts: [], availability_settings: Array.from({ length: 7 }, (_, day_of_week) => ({ day_of_week, start_time: '08:00', end_time: '18:00', is_available: true })) };
  const emails = [], outbound = [], analytics = [], logs = [], handlers = {}, modules = new Map();
  let sequence = 0, failClientEmail = false;
  const alertKeys = new Set();
  const value = (row, key) => key.includes('->>') ? row[key.split('->>')[0]]?.[key.split('->>')[1]] : row[key];
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.columns = '*'; this.mode = 'read'; }
    select(columns = '*') { this.columns = columns; return this; }
    eq(k, v) { this.filters.push(r => value(r, k) === v); return this; }
    neq(k, v) { this.filters.push(r => value(r, k) !== v); return this; }
    is(k, v) { this.filters.push(r => (value(r, k) ?? null) === v); return this; }
    in(k, v) { this.filters.push(r => v.includes(value(r, k))); return this; }
    gte(k, v) { this.filters.push(r => value(r, k) >= v); return this; }
    contains(k, v) { this.filters.push(r => Object.entries(v).every(([key, val]) => r[k]?.[key] === val)); return this; }
    order() { return this; }
    limit() { return this; }
    abortSignal() { return this; }
    insert(data) { this.mode = 'insert'; this.payload = data; return this; }
    update(data) { this.mode = 'update'; this.payload = data; return this; }
    delete() { this.mode = 'delete'; return this; }
    single() { this.one = true; return this; }
    maybeSingle() { this.one = true; return this; }
    then(resolvePromise, reject) {
      try {
        const table = tables[this.table] ??= [];
        let rows = table.filter(r => this.filters.every(f => f(r)));
        if (this.mode === 'insert') {
          const row = { id: (++sequence, webcrypto.randomUUID()), created_at: new Date().toISOString(), notes: null, client_notes: null, ...structuredClone(this.payload) };
          table.push(row); rows = [row];
        } else if (this.mode === 'update') rows.forEach(r => Object.assign(r, structuredClone(this.payload)));
        else if (this.mode === 'delete') tables[this.table] = table.filter(r => !rows.includes(r));
        const result = rows.map(r => this.columns === '*' ? structuredClone(r) : Object.fromEntries(this.columns.split(',').map(k => [k.trim(), structuredClone(r[k.trim()])])));
        return Promise.resolve({ data: this.one ? result[0] ?? null : result, error: null }).then(resolvePromise, reject);
      } catch (e) { return Promise.reject(e).then(resolvePromise, reject); }
    }
  }
  const invoke = async (name, { body }) => {
    if (!handlers[name]) return { data: { available: true }, error: null };
    const response = await handlers[name](new Request('https://fixture.invalid', { method: 'POST', body: JSON.stringify(body) }));
    return { data: await response.json(), error: response.ok ? null : new Error(`handler ${name} returned ${response.status}`) };
  };
  const supabase = { from: t => new Query(t), functions: { invoke } };
  async function fakeFetch(url, options = {}) {
    outbound.push({ url: String(url), body: options.body });
    if (String(url).includes('zoom.us/oauth')) return Response.json({ access_token: 'fixture-only' });
    if (String(url).includes('/meetings')) return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: ++sequence, join_url: 'https://zoom.invalid/fixture' });
    if (String(url).includes('/payment-links')) return Response.json({ payment_link: { id: 'fixture-link', order_id: 'fixture-order', url: 'https://square.invalid/checkout' } });
    if (String(url).includes('/orders/')) return Response.json({ order: { location_id: 'fixture-only', state: 'COMPLETED', total_money: { amount: 15000, currency: 'USD' }, tenders: [{ payment_id: 'fixture-payment' }] } });
    if (String(url).includes('/functions/v1/')) return Response.json({ success: true });
    if (String(url).includes('api.telegram.org')) return Response.json({ ok: true });
    throw new Error(`Unexpected network attempt blocked: ${url}`);
  }
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const exports = {}; modules.set(path, exports);
    const require = spec => {
      if (spec.includes('http/server.ts')) return { serve: fn => { handlers[path.split('/').at(-2)] = fn; } };
      if (spec.includes('supabase-js')) return { createClient: () => supabase };
      if (spec.startsWith('https:')) return {};
      if (spec.endsWith('/auth.ts')) return { isServiceRoleRequest: async () => true, unauthorized: () => new Response(null, { status: 401 }) };
      // Owner alerts dedupe through the rate limiter: allow each owner-alert key once.
      if (spec.endsWith('/rateLimit.ts')) return { checkRateLimit: async (_client, key) => !String(key).startsWith('owner-alert:') || (alertKeys.has(key) ? false : (alertKeys.add(key), true)), getClientIp: () => 'fixture' };
      if (spec.endsWith('/spine.ts')) return { enqueueSpineEvent: async (...args) => analytics.push(args.slice(0, 2)), extractUtm: () => ({}) };
      if (spec.endsWith('/crm.ts')) return { upsertCrmContact: async (...args) => { analytics.push(args[1]); return { data: { id: 'crm' }, error: null }; } };
      const target = resolve(root, dirname(path), spec).slice(root.length + 1);
      const result = load(target);
      if (spec.endsWith('/resend.ts')) return { ...result, sendResendEmail: async payload => {
        if (failClientEmail && payload.to !== 'matt@freedominterventions.com') throw new Error('Synthetic client delivery failure');
        emails.push(payload); return 'fixture-email';
      }, sendSystemEmail: async payload => { emails.push(payload); } };
      return result;
    };
    // Edge entrypoints call serve() only under `import.meta.main`; run them as the entry here.
    const code = ts.transpileModule(read(path).replace(/\bimport\.meta\.main\b/g, 'true'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(code, { exports, require, Request, Response, Headers, URL, URLSearchParams, TextEncoder, AbortController, setTimeout, clearTimeout, Uint8Array, crypto: webcrypto, btoa, atob, fetch: fakeFetch, Deno: { env: { get: () => 'fixture-only' } }, console: Object.fromEntries(['log', 'warn', 'error'].map(k => [k, (...args) => logs.push(args)])) }, { filename: path });
    return exports;
  }
  const notes = load('supabase/functions/_shared/clientNotes.ts');
  for (const name of ['square-booking', 'contracts', 'send-booking-confirmation', 'square-webhook']) load(`supabase/functions/${name}/index.ts`);
  const call = async (name, body) => {
    const rawBody = JSON.stringify(body);
    const headers = name === 'square-webhook' ? { 'x-square-hmacsha256-signature': createHmac('sha256', 'fixture-only').update('fixture-only' + rawBody).digest('base64') } : {};
    const response = await handlers[name](new Request('https://fixture.invalid', { method: 'POST', headers, body: rawBody }));
    return { status: response.status, body: await response.json() };
  };
  return { tables, emails, outbound, analytics, logs, notes, call, setFailClientEmail: v => { failClientEmail = v; } };
}

