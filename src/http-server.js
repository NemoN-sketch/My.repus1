const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { loadItems } = require('./data');
const { filterItems, stats } = require('./query');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function parseStrictNumber(val) {
  if (typeof val !== 'string' || val.trim() === '') return NaN;
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    ...extraHeaders,
  });
  res.end(body);
}

function createServer({
  dataFile = path.join(__dirname, '..', 'data', 'items.json'),
  publicDir = path.join(__dirname, '..', 'public'),
} = {}) {
  const resolvedPublic = path.resolve(publicDir);

  return http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    // 1. Healthcheck
    if (pathname === '/health') {
      if (method !== 'GET') {
        res.writeHead(405, {
          'Content-Type': 'application/json; charset=utf-8',
          Allow: 'GET',
        });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    // 2. API маршрути
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        res.end();
        return;
      }

      const isItemsList = pathname === '/api/items';
      const isStats = pathname === '/api/stats';
      const itemMatch = /^\/api\/items\/([^/]+)$/.exec(pathname);

      if (!isItemsList && !isStats && !itemMatch) {
        sendJson(res, 404, { error: 'Not Found' });
        return;
      }

      if (method !== 'GET') {
        sendJson(res, 405, { error: 'Method Not Allowed' }, { Allow: 'GET, OPTIONS' });
        return;
      }

      let items;
      try {
        items = loadItems(dataFile);
      } catch (err) {
        sendJson(res, 500, { error: 'Failed to load items data' });
        return;
      }

      if (isItemsList) {
        const filters = {};
        const category = parsedUrl.searchParams.get('category');
        const minPriceRaw = parsedUrl.searchParams.get('minPrice');
        const maxPriceRaw = parsedUrl.searchParams.get('maxPrice');

        if (category !== null && category !== '') {
          filters.category = category;
        }
        if (minPriceRaw !== null && minPriceRaw !== '') {
          const minPrice = parseStrictNumber(minPriceRaw);
          if (Number.isNaN(minPrice)) {
            sendJson(res, 400, { error: 'Invalid minPrice parameter' });
            return;
          }
          filters.minPrice = minPrice;
        }
        if (maxPriceRaw !== null && maxPriceRaw !== '') {
          const maxPrice = parseStrictNumber(maxPriceRaw);
          if (Number.isNaN(maxPrice)) {
            sendJson(res, 400, { error: 'Invalid maxPrice parameter' });
            return;
          }
          filters.maxPrice = maxPrice;
        }

        const filtered = filterItems(items, filters);
        sendJson(res, 200, filtered);
        return;
      }

      if (isStats) {
        const filters = {};
        const category = parsedUrl.searchParams.get('category');
        if (category !== null && category !== '') {
          filters.category = category;
        }
        const filtered = filterItems(items, filters);
        sendJson(res, 200, stats(filtered));
        return;
      }

      if (itemMatch) {
        const rawId = itemMatch[1];
        if (!/^[1-9]\d*$/.test(rawId)) {
          sendJson(res, 400, { error: 'Invalid item id' });
          return;
        }
        const id = Number(rawId);
        const found = items.find((item) => item.id === id);
        if (!found) {
          sendJson(res, 404, { error: 'Item not found' });
          return;
        }
        sendJson(res, 200, found);
        return;
      }
    }

    // 3. Статичні файли з папки public
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (decodedPath === '/') {
      decodedPath = '/index.html';
    }

    const relativePath = decodedPath.replace(/^\/+/, '');
    const filePath = path.resolve(resolvedPublic, relativePath);

    // Захист від виходу за межі папки public (path traversal)
    if (filePath !== resolvedPublic && !filePath.startsWith(resolvedPublic + path.sep)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    fs.stat(filePath, (err, fileStat) => {
      if (err || !fileStat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, { 'Content-Type': contentType });
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => console.log(`http://localhost:${port}`));
}

module.exports = { createServer };
