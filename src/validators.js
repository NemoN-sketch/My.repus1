class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function parsePositiveId(raw) {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

function isValidDateString(val) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validateCategoryBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Validation failed', [{ field: 'name', message: 'must be a string 1..50 chars' }]);
  }
  const { name } = body;
  if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 50) {
    throw new ApiError(400, 'Validation failed', [{ field: 'name', message: 'must be a string 1..50 chars' }]);
  }
  return name.trim();
}

function validateProductFields(body, { partial = false } = {}) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const details = [];
  const clean = {};

  if (!partial || 'title' in b) {
    if (typeof b.title !== 'string' || b.title.trim().length < 1 || b.title.trim().length > 100) {
      details.push({ field: 'title', message: 'string 1..100 chars required' });
    } else clean.title = b.title.trim();
  }
  if (!partial || 'categoryId' in b) {
    if (typeof b.categoryId !== 'number' || !Number.isInteger(b.categoryId) || b.categoryId < 1) {
      details.push({ field: 'categoryId', message: 'existing category id required' });
    } else clean.categoryId = b.categoryId;
  }
  if (!partial || 'price' in b) {
    if (typeof b.price !== 'number' || !Number.isFinite(b.price) || b.price < 0) {
      details.push({ field: 'price', message: 'number >= 0' });
    } else clean.price = b.price;
  }
  if (!partial || 'quantity' in b) {
    if (typeof b.quantity !== 'number' || !Number.isInteger(b.quantity) || b.quantity < 0) {
      details.push({ field: 'quantity', message: 'integer >= 0' });
    } else clean.quantity = b.quantity;
  }
  if (!partial || 'date' in b) {
    if (!isValidDateString(b.date)) {
      details.push({ field: 'date', message: 'valid date YYYY-MM-DD required' });
    } else clean.date = b.date;
  }

  if (details.length > 0) throw new ApiError(400, 'Validation failed', details);
  return clean;
}

module.exports = { ApiError, parsePositiveId, validateCategoryBody, validateProductFields };
