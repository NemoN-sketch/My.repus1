const crypto = require('node:crypto');
const express = require('express');
const { ApiError } = require('./validators');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored).split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
}

function signJwt(payload, secret, ttlSec = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token, secret) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(`${headerB64}.${bodyB64}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256') return null;
    const payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function setupAuth(db, authConfig) {
  if (!authConfig) {
    const pass = (req, res, next) => next();
    return { authRouter: null, requireAuth: pass, requireAdmin: pass };
  }

  const { secret, tokenTtl = 3600, adminEmails = [] } = authConfig;
  if (!secret || String(secret).length < 16) {
    throw new Error('JWT secret must be at least 16 characters');
  }
  const admins = new Set(adminEmails.map((e) => String(e).trim().toLowerCase()));

  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) return next(new ApiError(401, 'Unauthorized'));

    const payload = verifyJwt(match[1], secret);
    if (!payload || !payload.sub) return next(new ApiError(401, 'Invalid or expired token'));

    const user = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(payload.sub);
    if (!user) return next(new ApiError(401, 'User not found'));

    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
      return next(new ApiError(403, 'Forbidden'));
    }
    next();
  }

  const authRouter = express.Router();

  authRouter.post('/register', (req, res) => {
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const details = [];
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      details.push({ field: 'email', message: 'valid email required' });
    }
    if (password.length < 8) {
      details.push({ field: 'password', message: 'password must be at least 8 chars' });
    }
    if (details.length) throw new ApiError(400, 'Validation failed', details);

    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
      throw new ApiError(409, 'Email already registered');
    }

    const role = admins.has(email) ? 'admin' : 'user';
    const passwordHash = hashPassword(password);
    const info = db.prepare('INSERT INTO users (email, passwordHash, role) VALUES (?, ?, ?)').run(email, passwordHash, role);
    const created = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(Number(info.lastInsertRowid));

    res.status(201).json(created);
  });

  authRouter.post('/login', (req, res) => {
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';

    const user = email ? db.prepare('SELECT id, email, passwordHash, role FROM users WHERE email = ?').get(email) : null;
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new ApiError(401, 'Invalid email or password');
    }

    const token = signJwt({ sub: user.id, role: user.role }, secret, tokenTtl);
    res.json({ token });
  });

  authRouter.get('/me', requireAuth, (req, res) => {
    res.json(req.user);
  });

  return { authRouter, requireAuth, requireAdmin };
}

module.exports = { setupAuth };
