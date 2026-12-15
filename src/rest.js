const express = require('express');
const path = require('node:path');
const { initDb } = require('./db');
const { ApiError, parsePositiveId, validateCategoryBody, validateProductFields } = require('./validators');
const { setupAuth } = require('./auth');

const COLS = 'id, title, categoryId, price, quantity, date';

function createRestApp({
  dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'app.db'),
  auth,
} = {}) {
  const db = initDb(dbFile);
  const app = express();
  app.use(express.json());

  const { authRouter, requireAuth, requireAdmin } = setupAuth(db, auth);
  const api = express.Router();

  if (authRouter) {
    api.use('/auth', authRouter);
  }

  // Категорії (GET — усім; POST, PATCH, DELETE — лише admin)
  api.get('/categories', (req, res) => {
    res.json(db.prepare('SELECT id, name FROM categories ORDER BY id ASC').all());
  });

  api.post('/categories', requireAuth, requireAdmin, (req, res) => {
    const name = validateCategoryBody(req.body);
    if (db.prepare('SELECT id FROM categories WHERE name = ?').get(name)) throw new ApiError(409, 'Category exists');
    const info = db.prepare('INSERT INTO categories (name) VALUES (?)').run(name);
    const created = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).location(`/api/categories/${created.id}`).json(created);
  });

  api.get('/categories/:id', (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    const row = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id);
    if (!row) throw new ApiError(404, 'Category not found');
    res.json(row);
  });

  api.get('/categories/:id/products', (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(id)) throw new ApiError(404, 'Category not found');
    res.json(db.prepare(`SELECT ${COLS} FROM products WHERE categoryId = ? ORDER BY id ASC`).all(id));
  });

  api.patch('/categories/:id', requireAuth, requireAdmin, (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(id)) throw new ApiError(404, 'Category not found');
    const name = validateCategoryBody(req.body);
    if (db.prepare('SELECT id FROM categories WHERE name = ? AND id != ?').get(name, id)) throw new ApiError(409, 'Category exists');
    db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
    res.json(db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id));
  });

  api.delete('/categories/:id', requireAuth, requireAdmin, (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(id)) throw new ApiError(404, 'Category not found');
    if (db.prepare('SELECT id FROM products WHERE categoryId = ? LIMIT 1').get(id)) throw new ApiError(409, 'Category has products');
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    res.status(204).end();
  });

  // Товари (GET — усім; POST, PUT, PATCH, DELETE — будь-який автентифікований користувач)
  api.get('/products', (req, res) => {
    const { categoryId, minPrice, maxPrice, sort = 'id', limit = '50', offset = '0' } = req.query;
    const cond = [], params = [];

    if (categoryId !== undefined && categoryId !== '') {
      const cid = parsePositiveId(String(categoryId));
      if (!cid) throw new ApiError(400, 'Invalid categoryId');
      cond.push('categoryId = ?'); params.push(cid);
    }
    if (minPrice !== undefined && minPrice !== '') {
      const min = Number(minPrice);
      if (String(minPrice).trim() === '' || !Number.isFinite(min) || min < 0) throw new ApiError(400, 'Invalid minPrice');
      cond.push('price >= ?'); params.push(min);
    }
    if (maxPrice !== undefined && maxPrice !== '') {
      const max = Number(maxPrice);
      if (String(maxPrice).trim() === '' || !Number.isFinite(max) || max < 0) throw new ApiError(400, 'Invalid maxPrice');
      cond.push('price <= ?'); params.push(max);
    }

    const sortMap = { id: 'id ASC', price: 'price ASC, id ASC', '-price': 'price DESC, id ASC', title: 'title ASC, id ASC', '-title': 'title DESC, id ASC' };
    const orderBy = sortMap[String(sort)];
    if (!orderBy) throw new ApiError(400, 'Invalid sort');

    const lim = Number(String(limit).trim()), off = Number(String(offset).trim());
    if (!/^\d+$/.test(String(limit).trim()) || lim < 1 || lim > 100) throw new ApiError(400, 'Invalid limit');
    if (!/^\d+$/.test(String(offset).trim()) || off < 0) throw new ApiError(400, 'Invalid offset');

    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM products ${where}`).get(...params).c);
    const rows = db.prepare(`SELECT ${COLS} FROM products ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`).all(...params, lim, off);
    res.setHeader('X-Total-Count', String(total)).json(rows);
  });

  api.post('/products', requireAuth, (req, res) => {
    const clean = validateProductFields(req.body);
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(clean.categoryId)) {
      throw new ApiError(400, 'Validation failed', [{ field: 'categoryId', message: 'category does not exist' }]);
    }
    const info = db.prepare('INSERT INTO products (title, categoryId, price, quantity, date) VALUES (?, ?, ?, ?, ?)').run(clean.title, clean.categoryId, clean.price, clean.quantity, clean.date);
    const created = db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(Number(info.lastInsertRowid));
    res.status(201).location(`/api/products/${created.id}`).json(created);
  });

  api.get('/products/:id', (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    const row = db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(id);
    if (!row) throw new ApiError(404, 'Product not found');
    res.json(row);
  });

  api.put('/products/:id', requireAuth, (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw new ApiError(404, 'Product not found');
    const clean = validateProductFields(req.body);
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(clean.categoryId)) {
      throw new ApiError(400, 'Validation failed', [{ field: 'categoryId', message: 'category does not exist' }]);
    }
    db.prepare('UPDATE products SET title = ?, categoryId = ?, price = ?, quantity = ?, date = ? WHERE id = ?').run(clean.title, clean.categoryId, clean.price, clean.quantity, clean.date, id);
    res.json(db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(id));
  });

  api.patch('/products/:id', requireAuth, (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    const existing = db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(id);
    if (!existing) throw new ApiError(404, 'Product not found');
    const clean = validateProductFields(req.body, { partial: true });
    if (clean.categoryId !== undefined && !db.prepare('SELECT id FROM categories WHERE id = ?').get(clean.categoryId)) {
      throw new ApiError(400, 'Validation failed', [{ field: 'categoryId', message: 'category does not exist' }]);
    }
    const m = { ...existing, ...clean };
    db.prepare('UPDATE products SET title = ?, categoryId = ?, price = ?, quantity = ?, date = ? WHERE id = ?').run(m.title, m.categoryId, m.price, m.quantity, m.date, id);
    res.json(db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(id));
  });

  api.delete('/products/:id', requireAuth, (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) throw new ApiError(400, 'Invalid id');
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw new ApiError(404, 'Product not found');
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    res.status(204).end();
  });

  app.use('/api', api);
  app.use((req, res, next) => next(new ApiError(404, 'Not Found')));
  app.use((err, req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) return res.status(400).json({ error: 'Invalid JSON' });
    if (err instanceof ApiError) return res.status(err.status).json(err.details ? { error: err.message, details: err.details } : { error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  });

  const closeDb = () => {
    try {
      if (db && db.isOpen !== false) db.close();
    } catch {}
  };

  const origListen = app.listen.bind(app);
  app.listen = (...args) => {
    const server = origListen(...args);
    server.on('close', closeDb);
    return server;
  };

  process.prependOnceListener('exit', closeDb);

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const auth = process.env.JWT_SECRET
    ? {
        secret: process.env.JWT_SECRET,
        tokenTtl: Number(process.env.TOKEN_TTL) || 3600,
        adminEmails: (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean),
      }
    : undefined;
  createRestApp({ auth }).listen(port, () => console.log(`http://localhost:${port}/api`));
}

module.exports = { createRestApp };
