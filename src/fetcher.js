async function fetchJson(url, { timeout = 2000, retries = 0 } = {}) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
      });

      if (!response.ok) {
        const httpErr = new Error(`HTTP ${response.status}`);
        httpErr.status = response.status;
        if (response.status >= 400 && response.status < 500) {
          httpErr.noRetry = true;
        }
        throw httpErr;
      }

      try {
        return await response.json();
      } catch {
        const jsonErr = new Error('Invalid JSON response');
        jsonErr.noRetry = true;
        throw jsonErr;
      }
    } catch (err) {
      let normalizedErr = err;
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        normalizedErr = new Error(`Request timeout after ${timeout}ms`);
      }

      lastError = normalizedErr;

      if (normalizedErr.noRetry || attempt === retries) {
        throw lastError;
      }
    }
  }

  throw lastError;
}

async function loadAll(urls, { mode = 'parallel', timeout, retries } = {}) {
  if (mode === 'sequential') {
    const results = [];
    for (const url of urls) {
      try {
        const data = await fetchJson(url, { timeout, retries });
        results.push({ url, ok: true, data });
      } catch (err) {
        results.push({ url, ok: false, error: err.message });
      }
    }
    return results;
  }

  const tasks = urls.map(async (url) => {
    try {
      const data = await fetchJson(url, { timeout, retries });
      return { url, ok: true, data };
    } catch (err) {
      return { url, ok: false, error: err.message };
    }
  });

  return Promise.all(tasks);
}

module.exports = {
  fetchJson,
  loadAll,
};
