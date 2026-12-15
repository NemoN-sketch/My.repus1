const fs = require('node:fs');

function loadItems(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error('Data file must contain a JSON array');
  }

  return parsed;
}

module.exports = {
  loadItems,
};
