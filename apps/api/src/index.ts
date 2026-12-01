import { createDatabase, runMigrations } from './db.js';
import { seedDemoData } from './seed.js';
import { buildApp } from './server.js';

async function main() {
  const driver = process.env.DB_DRIVER === 'postgres' ? 'postgres' : 'pglite';
  const db = await createDatabase({
    driver,
    databaseUrl: process.env.DATABASE_URL,
    pgliteDataDir: process.env.PGLITE_DATA_DIR ?? './data/jeevmesh-pg',
  });

  await runMigrations(db);
  if (process.env.ENABLE_DEMO_SEED !== 'false' && process.env.NODE_ENV !== 'production') {
    await seedDemoData(db);
  }

  const app = await buildApp({
    db,
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
    security: {
      accessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev-only-change-before-staging-access-secret-32b',
      refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev-only-change-before-staging-refresh-secret-32b',
      accessTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
      refreshTtlSeconds: Number(process.env.REFRESH_TOKEN_TTL_SECONDS ?? 604800),
      cookieSecure: process.env.COOKIE_SECURE === 'true',
    },
  });

  const port = Number(process.env.API_PORT ?? 4000);
  const host = process.env.API_HOST ?? '127.0.0.1';

  await app.listen({ port, host });
  console.log(`JeevMesh API listening on http://${host}:${port} (db=${driver})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
