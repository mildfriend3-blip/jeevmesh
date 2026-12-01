import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const target = process.argv[2]; // 'api' | 'web'

if (target === 'api') {
  const outRoot = join('apps', 'cf-api', '.cloudflare', 'output', 'v0');
  const workerDir = join(outRoot, 'workers', 'default');
  const bundleDir = join(workerDir, 'bundle');
  rmSync(outRoot, { recursive: true, force: true });
  mkdirSync(bundleDir, { recursive: true });

  await build({
    entryPoints: ['apps/cf-api/src/index.ts'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    platform: 'browser',
    outfile: join(bundleDir, 'index.js'),
    minify: true,
  });

  writeFileSync(
    join(outRoot, 'config.json'),
    JSON.stringify({ buildContext: { isPreview: false } }, null, 2)
  );
  writeFileSync(
    join(workerDir, 'worker.config.json'),
    JSON.stringify(
      {
        name: 'jeevmesh-api',
        compatibilityDate: '2026-09-17',
        workersDev: true,
        observability: { enabled: true },
        env: {
          DB: {
            type: 'd1',
            id: 'c7cec101-c444-4ebd-8066-920ca6e52001',
            name: 'jeevmesh-db',
          },
          CORS_ORIGIN: {
            type: 'text',
            value: 'https://jeevmesh-web.mildfriend3-actionproof.workers.dev,http://localhost:3000',
          },
          APP_STAGE: {
            type: 'text',
            value: 'staging_cloudflare',
          },
        },
        manifest: {
          type: 'complete',
          mainModule: 'index.js',
          modules: {
            'index.js': { type: 'esm' },
          },
        },
      },
      null,
      2
    )
  );
  console.log('Built apps/cf-api/.cloudflare/output/v0');
} else if (target === 'web') {
  const outRoot = join('apps', 'cf-web', '.cloudflare', 'output', 'v0');
  const workerDir = join(outRoot, 'workers', 'default');
  const assetsDir = join(workerDir, 'assets');
  rmSync(outRoot, { recursive: true, force: true });
  mkdirSync(assetsDir, { recursive: true });

  cpSync(join('apps', 'web', 'out'), assetsDir, { recursive: true });

  writeFileSync(
    join(outRoot, 'config.json'),
    JSON.stringify({ buildContext: { isPreview: false } }, null, 2)
  );
  writeFileSync(
    join(workerDir, 'worker.config.json'),
    JSON.stringify(
      {
        name: 'jeevmesh-web',
        compatibilityDate: '2026-09-17',
        workersDev: true,
        assets: {
          htmlHandling: 'auto-trailing-slash',
          notFoundHandling: 'single-page-application',
        },
      },
      null,
      2
    )
  );
  console.log('Built apps/cf-web/.cloudflare/output/v0');
} else {
  console.error('Usage: node scripts/build-cf-deployments.mjs <api|web>');
  process.exit(1);
}
