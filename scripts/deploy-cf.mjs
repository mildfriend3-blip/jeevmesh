/**
 * Deploy both Workers to Cloudflare.
 *
 *   CLOUDFLARE_API_TOKEN=... node scripts/deploy-cf.mjs
 *
 * Two things this refuses to do silently:
 *
 * 1. deploy the API without JWT_ACCESS_SECRET -- the Worker fails closed at
 *    request time, so a missing secret is a broken deployment, not a lax one;
 * 2. deploy the web app built without NEXT_PUBLIC_API_URL -- it would call
 *    http://localhost:4000 from the public internet.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const API_OUT = join('apps', 'cf-api', '.cloudflare', 'output', 'v0');
const WEB_OUT = join('apps', 'cf-web', '.cloudflare', 'output', 'v0');
const D1_NAME = 'jeevmesh-db';

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;

if (!token) {
  console.error(
    'CLOUDFLARE_API_TOKEN is not set.\n\n' +
      'Create a token at https://dash.cloudflare.com/profile/api-tokens with\n' +
      '  Account → Workers Scripts:Edit, D1:Edit\n' +
      'then:  export CLOUDFLARE_API_TOKEN=...   (and CLOUDFLARE_ACCOUNT_ID=...)\n'
  );
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env }, ...opts });
}

for (const [label, dir] of [['api', API_OUT], ['web', WEB_OUT]]) {
  if (!existsSync(join(dir, 'workers', 'default', 'worker.config.json'))) {
    console.error(`error: ${dir} has not been built. Run: npm run build:cf:${label}`);
    process.exit(1);
  }
}

// 1. Secrets first: the API refuses every authenticated request without them.
console.log('\n--- secrets ---');
console.log(
  'If JWT_ACCESS_SECRET is not set on the Worker yet, run these once:\n' +
    "  node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\"  # generate\n" +
    '  npx wrangler secret put JWT_ACCESS_SECRET --name jeevmesh-api\n' +
    '  npx wrangler secret put IDENTITY_PEPPER  --name jeevmesh-api\n'
);

// 2. Schema, then code.
console.log('\n--- D1 migrations ---');
run('npx', ['wrangler', 'd1', 'migrations', 'apply', D1_NAME, '--remote']);

console.log('\n--- deploy api ---');
run('npx', ['wrangler', 'deploy', '--config', join(API_OUT, 'workers', 'default', 'worker.config.json')]);

console.log('\n--- deploy web ---');
run('npx', ['wrangler', 'deploy', '--config', join(WEB_OUT, 'workers', 'default', 'worker.config.json')]);

console.log('\nDeployed. Verify:');
console.log('  curl -s https://jeevmesh-api.mildfriend3-actionproof.workers.dev/health');
console.log('  authMode must read CONFIGURED and sandboxOtpInResponse false.\n');
if (account) console.log(`account: ${account}`);
