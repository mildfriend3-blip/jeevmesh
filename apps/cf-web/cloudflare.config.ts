// Cloudflare Workers Static Assets configuration for JeevMesh 5-Portal Web App
export default {
  worker: {
    name: 'jeevmesh-web',
    compatibilityDate: '2026-09-17',
    workersDev: true,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: 'single-page-application',
    },
  },
};
