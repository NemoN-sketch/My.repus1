const fs = require('node:fs');
const readline = require('node:readline');

const LOG_REGEX = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(INFO|WARN|ERROR)\s+(.+)$/;

function analyzeLog(file) {
  return new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({
      input: stream,
      crlfDelay: Infinity,
    });

    let lines = 0;
    let invalid = 0;
    const levels = { INFO: 0, WARN: 0, ERROR: 0 };
    let first = null;
    let last = null;
    const errorCounts = new Map();

    let settled = false;
    const fail = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    stream.on('error', fail);
    rl.on('error', fail);

    rl.on('line', (line) => {
      if (line.trim() === '') {
        return;
      }

      const match = LOG_REGEX.exec(line);
      if (!match) {
        invalid += 1;
        return;
      }

      const [, timestamp, level, message] = match;
      lines += 1;
      levels[level] += 1;

      if (first === null) {
        first = timestamp;
      }
      last = timestamp;

      if (level === 'ERROR') {
        errorCounts.set(message, (errorCounts.get(message) || 0) + 1);
      }
    });

    rl.on('close', () => {
      if (settled) return;
      settled = true;

      const topErrors = Array.from(errorCounts.entries())
        .map(([message, count]) => ({ message, count }))
        .sort((a, b) => {
          if (b.count !== a.count) {
            return b.count - a.count;
          }
          return a.message.localeCompare(b.message);
        })
        .slice(0, 3);

      resolve({
        lines,
        invalid,
        levels,
        first,
        last,
        topErrors,
      });
    });
  });
}

module.exports = {
  analyzeLog,
};
