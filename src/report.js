const path = require('node:path');
const { loadItems } = require('./data');
const { filterItems, groupCount, stats, topN } = require('./query');

const COMMANDS = ['list', 'group', 'stats', 'top'];

const ALLOWED_OPTIONS = {
  list: ['--category', '--min-price', '--max-price', '--file'],
  group: ['--by', '--file'],
  stats: ['--category', '--file'],
  top: ['--n', '--by', '--file'],
};

function fail(message, code) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseNumber(val) {
  if (typeof val !== 'string' || val.trim() === '') return NaN;
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
}

function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || !COMMANDS.includes(command)) {
    fail('Missing or unknown command.', 1);
  }

  const allowed = ALLOWED_OPTIONS[command];
  const opts = {};

  for (let i = 1; i < args.length; i += 2) {
    const flag = args[i];
    if (!allowed.includes(flag)) {
      fail(`Unknown option: ${flag}`, 1);
    }
    if (i + 1 >= args.length) {
      fail(`Missing value for option: ${flag}`, 3);
    }
    opts[flag] = args[i + 1];
  }

  if (command === 'group' && !opts['--by']) {
    fail('Option --by is required for group command.', 2);
  }
  if (command === 'top' && !opts['--n']) {
    fail('Option --n is required for top command.', 2);
  }

  const filters = {};
  if (opts['--category'] !== undefined) {
    if (opts['--category'] === '') fail('Invalid --category value.', 3);
    filters.category = opts['--category'];
  }
  if (opts['--min-price'] !== undefined) {
    const min = parseNumber(opts['--min-price']);
    if (Number.isNaN(min)) fail('Invalid --min-price value.', 3);
    filters.minPrice = min;
  }
  if (opts['--max-price'] !== undefined) {
    const max = parseNumber(opts['--max-price']);
    if (Number.isNaN(max)) fail('Invalid --max-price value.', 3);
    filters.maxPrice = max;
  }

  if (command === 'group') {
    if (!['category', 'year'].includes(opts['--by'])) {
      fail('Option --by for group must be "category" or "year".', 3);
    }
  }

  let topLimit;
  let topField = 'price';
  if (command === 'top') {
    const n = parseNumber(opts['--n']);
    if (!Number.isInteger(n) || n < 1) {
      fail('Option --n must be an integer >= 1.', 3);
    }
    topLimit = n;

    if (opts['--by'] !== undefined) {
      if (!['price', 'quantity'].includes(opts['--by'])) {
        fail('Option --by for top must be "price" or "quantity".', 3);
      }
      topField = opts['--by'];
    }
  }

  const filePath = opts['--file']
    ? opts['--file']
    : path.join(__dirname, '..', 'data', 'items.json');

  let items;
  try {
    items = loadItems(filePath);
  } catch (err) {
    fail(`Failed to load data file: ${err.message}`, 4);
  }

  let result;
  if (command === 'list') {
    result = filterItems(items, filters);
  } else if (command === 'group') {
    result = groupCount(items, opts['--by']);
  } else if (command === 'stats') {
    const filtered = filterItems(items, filters);
    result = stats(filtered);
  } else if (command === 'top') {
    result = topN(items, topLimit, topField);
  }

  console.log(JSON.stringify(result, null, 2));
}

main();
