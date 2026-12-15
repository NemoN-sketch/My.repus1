const { loadAll } = require('./fetcher');
const { analyzeLog } = require('./logstats');

function fail(message, code) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseStrictInt(val) {
  if (typeof val !== 'string' || !/^-?\d+$/.test(val.trim())) {
    return NaN;
  }
  return Number(val);
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || !['fetch', 'log'].includes(command)) {
    fail('Missing or unknown command. Expected "fetch" or "log".', 1);
  }

  if (command === 'fetch') {
    let mode = 'parallel';
    let timeout = 2000;
    let retries = 0;
    const urls = [];

    for (let i = 1; i < args.length; i++) {
      const arg = args[i];

      if (arg === '--sequential') {
        mode = 'sequential';
      } else if (arg === '--timeout') {
        if (i + 1 >= args.length) {
          fail('Missing value for --timeout.', 2);
        }
        const parsed = parseStrictInt(args[++i]);
        if (!Number.isInteger(parsed) || parsed < 1) {
          fail('Invalid --timeout value. Must be an integer >= 1.', 3);
        }
        timeout = parsed;
      } else if (arg === '--retries') {
        if (i + 1 >= args.length) {
          fail('Missing value for --retries.', 2);
        }
        const parsed = parseStrictInt(args[++i]);
        if (!Number.isInteger(parsed) || parsed < 0) {
          fail('Invalid --retries value. Must be an integer >= 0.', 3);
        }
        retries = parsed;
      } else if (arg.startsWith('--')) {
        fail(`Unknown option: ${arg}`, 1);
      } else {
        urls.push(arg);
      }
    }

    if (urls.length === 0) {
      fail('At least one URL must be provided for fetch.', 2);
    }

    const results = await loadAll(urls, { mode, timeout, retries });
    console.log(JSON.stringify(results, null, 2));

    const hasFailure = results.some((item) => !item.ok);
    if (hasFailure) {
      process.exit(5);
    }
  } else if (command === 'log') {
    const positional = [];

    for (let i = 1; i < args.length; i++) {
      const arg = args[i];
      if (arg.startsWith('--')) {
        fail(`Unknown option: ${arg}`, 1);
      }
      positional.push(arg);
    }

    if (positional.length === 0) {
      fail('Missing log file path.', 2);
    }
    if (positional.length > 1) {
      fail(`Unexpected argument: ${positional[1]}`, 1);
    }

    const filePath = positional[0];
    try {
      const stats = await analyzeLog(filePath);
      console.log(JSON.stringify(stats, null, 2));
    } catch (err) {
      fail(`Failed to read log file: ${err.message}`, 4);
    }
  }
}

main();
