// Cloudflare Workers configuration for JeevMesh API + D1 (jeevmesh-db)
export default {
  worker: {
    name: 'jeevmesh-api',
    compatibilityDate: '2026-09-17',
    entrypoint: './src/index.ts',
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
  },
};
