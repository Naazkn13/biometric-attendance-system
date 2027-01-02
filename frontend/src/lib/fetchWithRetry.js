/**
 * Fetch wrapper that retries transient cold-start errors (502/503/504 or
 * network/CORS errors when Render Free tier is waking from sleep).
 */
export async function fetchWithRetry(url, options = {}, maxRetries = 4, delayMs = 5000) {
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      if ([502, 503, 504].includes(response.status) && attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}
