const express = require('express');
const path = require('node:path');
const { loadItems } = require('./data');
const { filterItems, stats } = require('./query');

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function parseStrictNumber(val) {
  if (typeof val !== 'string' || val.trim() === '') return NaN;
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
}

function createApp({
  dataFile = path.join(__dirname, '..', 'data', 'items.json'),
  publicDir = path.join(__dirname, '..', 'public'),
} = {}) {
  const app = express();

  // Власний middleware №1: замір часу відповіді X-Response-Time
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    const origWriteHead = res.writeHead;

    res.writeHead = function (...args) {
      if (!res.headersSent) {
        const diffMs = Number(process.hrtime.bigint() - start) / 1e6;
        res.setHeader('X-Response-Time', `${diffMs.toFixed(2)}ms`);
      }
      return origWriteHead.apply(this, args);
    };

    next();
  });

  // Власний middleware №2: CORS для /api
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      return res.sendStatus(204);
    }
    next();
  });

  // Healthcheck
  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // API маршрути через express.Router()
  const apiRouter = express.Router();

  apiRouter.get('/items', (req, res, next) => {
    try {
      const items = loadItems(dataFile);
      const filters = {};
      const { category, minPrice, maxPrice } = req.query;

      if (typeof category === 'string' && category !== '') {
        filters.category = category;
      }
      if (minPrice !== undefined && minPrice !== '') {
        const parsedMin = parseStrictNumber(String(minPrice));
        if (Number.isNaN(parsedMin)) {
          throw new HttpError(400, 'Invalid minPrice parameter');
        }
        filters.minPrice = parsedMin;
      }
      if (maxPrice !== undefined && maxPrice !== '') {
        const parsedMax = parseStrictNumber(String(maxPrice));
        if (Number.isNaN(parsedMax)) {
          throw new HttpError(400, 'Invalid maxPrice parameter');
        }
        filters.maxPrice = parsedMax;
      }

      res.json(filterItems(items, filters));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/items/:id', (req, res, next) => {
    try {
      const rawId = req.params.id;
      if (!/^[1-9]\d*$/.test(rawId)) {
        throw new HttpError(400, 'Invalid item id');
      }
      const items = loadItems(dataFile);
      const found = items.find((item) => item.id === Number(rawId));
      if (!found) {
        throw new HttpError(404, 'Item not found');
      }
      res.json(found);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/stats', (req, res, next) => {
    try {
      const items = loadItems(dataFile);
      const filters = {};
      const { category } = req.query;
      if (typeof category === 'string' && category !== '') {
        filters.category = category;
      }
      res.json(stats(filterItems(items, filters)));
    } catch (err) {
      next(err);
    }
  });

  // Обробка невідомих маршрутів та заборонених методів у /api
  apiRouter.all(['/items', '/items/:id', '/stats'], (req, res, next) => {
    next(new HttpError(405, 'Method Not Allowed', { Allow: 'GET, OPTIONS' }));
  });

  apiRouter.use((req, res, next) => {
    next(new HttpError(404, 'Not Found'));
  });

  app.use('/api', apiRouter);

  // Статичні файли з папки public
  app.use(express.static(publicDir));

  // 404 для неіснуючих статичних файлів
  app.use((req, res) => {
    res.status(404).type('text/plain').send('Not Found');
  });

  // Централізована обробка помилок (4 параметри)
  app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (err.headers) {
      for (const [key, val] of Object.entries(err.headers)) {
        res.setHeader(key, val);
      }
    }
    res.status(status).json({
      error: err.message || 'Internal Server Error',
    });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`http://localhost:${port}`));
}

module.exports = { createApp };
