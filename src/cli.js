const args = process.argv.slice(2);

const OPERATIONS = ['sum', 'avg', 'min', 'max', 'median'];

function printUsage() {
  console.log('Usage: node src/cli.js <operation> <number1> [number2 ...]');
  console.log('Operations: sum, avg, min, max, median');
}

function exitWithError(message, code) {
  console.error(`Error: ${message}`);
  process.exitCode = code;
}

if (args.includes('--help') || args.includes('-h')) {
  printUsage();
  process.exitCode = 0;
} else if (args.length === 0 || !OPERATIONS.includes(args[0])) {
  exitWithError('Missing or unknown operation. Use --help for usage.', 1);
} else if (args.length === 1) {
  exitWithError('No numbers provided.', 2);
} else {
  const operation = args[0];
  const rawNumbers = args.slice(1);
  const numberRegex = /^-?\d+(\.\d+)?$/;

  const numbers = [];
  let hasInvalidNumber = false;

  for (const item of rawNumbers) {
    if (!numberRegex.test(item)) {
      hasInvalidNumber = true;
      break;
    }
    const num = Number(item);
    if (!Number.isFinite(num)) {
      hasInvalidNumber = true;
      break;
    }
    numbers.push(num);
  }

  if (hasInvalidNumber) {
    exitWithError('All arguments after operation must be valid numbers.', 3);
  } else {
    let result;

    if (operation === 'sum') {
      result = numbers.reduce((acc, n) => acc + n, 0);
    } else if (operation === 'avg') {
      const sum = numbers.reduce((acc, n) => acc + n, 0);
      result = sum / numbers.length;
    } else if (operation === 'min') {
      result = Math.min(...numbers);
    } else if (operation === 'max') {
      result = Math.max(...numbers);
    } else if (operation === 'median') {
      const sorted = [...numbers].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      result =
        sorted.length % 2 !== 0
          ? sorted[mid]
          : (sorted[mid - 1] + sorted[mid]) / 2;
    }

    const formatted = Number(result.toFixed(2));
    console.log(String(formatted));
    process.exitCode = 0;
  }
}
