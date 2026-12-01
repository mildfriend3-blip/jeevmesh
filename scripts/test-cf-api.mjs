/**
 * Security regression tests for the Cloudflare Worker.
 *
 * The Worker is a default export with `fetch(request, env)`, so it can be driven
 * with a fake D1 and a plain Request -- no wrangler, no network, no account.
 *
 * Run: node scripts/test-cf-api.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// npm runs workspace scripts from the workspace directory, so resolve paths
// against the repository root rather than the current working directory.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const dir = mkdtempSync(join(tmpdir(), 'jeevmesh-cf-'));
const outfile = join(dir, 'worker.mjs');

await build({
  entryPoints: [join(repoRoot, 'apps/cf-api/src/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile,
  logLevel: 'silent',
});

const worker = (await import(outfile)).default;

/** Enough of D1 for the routes under test: every query returns no rows. */
const emptyDb = {
  prepare: () => ({
    bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({ success: true }) }),
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ success: true }),
  }),
};

const env = (over = {}) => ({ DB: emptyDb, CORS_ORIGIN: 'https://app.example', ...over });
const call = (path, init = {}, e = env()) =>
  worker.fetch(new Request(`https://api.example${path}`, init), e);

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(['ok', name]);
  } catch (err) {
    results.push(['fail', name, err.message]);
  }
}

// --- 1. no default signing key -------------------------------------------
await check('health reports a missing signing secret instead of inventing one', async () => {
  const res = await call('/health');
  const body = await res.json();
  assert.equal(body.authMode, 'MISCONFIGURED_NO_JWT_SECRET');
  assert.equal(body.sandboxOtpInResponse, false);
});

await check('an authenticated route refuses to run without a signing secret', async () => {
  const res = await call('/api/v1/citizen/profile', { headers: { Authorization: 'Bearer x.y.z' } });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'SERVER_MISCONFIGURED');
});

// --- 2. a forged token is rejected ---------------------------------------
await check('a token signed with the old default secret is rejected', async () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({
    sub: 'x', email: 'a@b.c', fullName: 'A', role: 'CENTRAL_MINISTRY',
    tenantId: 't', iat: 0, exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const { createHmac } = await import('node:crypto');
  const sig = createHmac('sha256', 'jeevmesh-cf-worker-staging-secret-rotate-via-secrets')
    .update(`${header}.${payload}`)
    .digest('base64url');
  const res = await call('/api/v1/citizen/profile', {
    headers: { Authorization: `Bearer ${header}.${payload}.${sig}` },
  }, env({ JWT_ACCESS_SECRET: 'a'.repeat(48) }));
  assert.equal(res.status, 401);
});

// --- 3. CORS never hands out a null origin -------------------------------
await check('a disallowed origin gets no Access-Control-Allow-Origin', async () => {
  const res = await call('/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(res.headers.get('Access-Control-Allow-Credentials'), null);
});

await check('the literal "null" origin is never echoed back', async () => {
  const res = await call('/health', { headers: { Origin: 'null' } });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

await check('an allow-listed origin is echoed with credentials', async () => {
  const res = await call('/health', { headers: { Origin: 'https://app.example' } });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://app.example');
  assert.equal(res.headers.get('Access-Control-Allow-Credentials'), 'true');
});

// --- 4. the sandbox OTP is opt-in ----------------------------------------
await check('the citizen OTP is not returned by default', async () => {
  const res = await call('/api/v1/auth/citizen/otp/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idType: 'AADHAAR', identifier: '123456789012' }),
  }, env({ JWT_ACCESS_SECRET: 'a'.repeat(48) }));
  const body = await res.json();
  assert.equal(body.sandboxOtpHint, undefined);
  assert.equal(body.otpDelivery, 'SERVER_SIDE_ONLY_USE_A_SANDBOX_OTP_VIEWER');
});

// --- 5. auth routes are rate limited -------------------------------------
await check('the auth routes rate-limit a single client', async () => {
  const e = env({ JWT_ACCESS_SECRET: 'a'.repeat(48) });
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, body: '{}' };
  let limited = false;
  for (let i = 0; i < 40; i++) {
    const res = await call('/api/v1/auth/login', init, e);
    if (res.status === 429) {
      limited = true;
      assert.ok(Number(res.headers.get('Retry-After')) >= 1);
      break;
    }
  }
  assert.ok(limited, 'expected a 429 within 40 requests');
});

// --- 6. errors do not leak internals -------------------------------------
await check('an internal error returns a generic message', async () => {
  const broken = { prepare: () => { throw new Error('D1_ERROR: no such table: users'); } };
  const res = await call('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'a@b.c', password: 'x' }),
  }, env({ JWT_ACCESS_SECRET: 'a'.repeat(48), DB: broken }));
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.message, 'Request could not be completed.');
  assert.ok(!JSON.stringify(body).includes('no such table'));
});

rmSync(dir, { recursive: true, force: true });

const failed = results.filter(([s]) => s === 'fail');
for (const [state, name, message] of results) {
  console.log(`${state === 'ok' ? '  ok  ' : '  FAIL'}  ${name}${message ? `\n        ${message}` : ''}`);
}
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
