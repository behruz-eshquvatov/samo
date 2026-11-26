const { getDefaultConfig } = require('expo/metro-config');
const https = require('https');

const config = getDefaultConfig(__dirname);

// Proxy /samo-proxy/* -> https://samo-backend-production.up.railway.app/* on Expo Web dev server
// so browser fetch() calls don't fail with CORS errors.
config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    return (req, res, next) => {
      if (req.url && req.url.startsWith('/samo-proxy/')) {
        const targetPath = req.url.replace('/samo-proxy', '');
        const options = {
          hostname: 'samo-backend-production.up.railway.app',
          port: 443,
          path: targetPath,
          method: req.method,
          headers: {
            ...req.headers,
            host: 'samo-backend-production.up.railway.app',
          },
        };
        delete options.headers.origin;
        delete options.headers.referer;

        const proxyReq = https.request(options, (proxyRes) => {
          const headers = {
            ...proxyRes.headers,
            'access-control-allow-origin': '*',
          };
          res.writeHead(proxyRes.statusCode || 502, headers);
          proxyRes.pipe(res, { end: true });
        });

        proxyReq.on('error', (err) => {
          res.writeHead(502, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Proxy error', detail: err.message }));
        });

        req.pipe(proxyReq, { end: true });
        return;
      }
      return metroMiddleware(req, res, next);
    };
  },
};

module.exports = config;
