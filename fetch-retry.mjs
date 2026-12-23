const TRANSIENT_STATUSES = [500, 502, 503, 504, 529];
const RETRY_DELAYS = [1000, 3000];
const MAX_WAIT = 10000;

function retryAfter(response) {
  const value = response.headers?.get?.("retry-after");
  if (!value) return 0;
  const wait = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(wait) ? Math.max(0, wait) : 0;
}

/**
 * 仅重试临时故障：限流、服务端错误、连接失败。
 * 超时默认不重试，因为服务可能已处理并计费；busyCodes 用于以 HTTP 200 返回限流错误码的服务。
 */
export function createRetryFetch({
  fetcher = (url, init) => globalThis.fetch(url, init),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  timeout = 27000, retryTimeout = false, retryRateLimit = true, busyCodes = []
} = {}) {
  return async function retryFetch(url, init = {}) {
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= RETRY_DELAYS.length;
      let wait = RETRY_DELAYS[attempt];
      try {
        // 每次尝试使用新的超时信号，避免等待时间占用下一次请求的时限。
        const response = await fetcher(url, {...init, signal: AbortSignal.timeout(timeout)});
        if (last) return response;
        if (response.ok) {
          if (!busyCodes.length || !response.clone) return response;
          const data = await response.clone().json().catch(() => null);
          if (!busyCodes.includes(String(data?.error_code ?? data?.errorCode))) return response;
        } else if (!TRANSIENT_STATUSES.includes(response.status) && !(response.status === 429 && retryRateLimit)) return response;
        wait = Math.max(wait, retryAfter(response));
        // 服务要求等待更久时直接报告错误，不让用户无提示地等待。
        if (wait > MAX_WAIT) return response;
      } catch (error) {
        const timedOut = ["TimeoutError", "AbortError"].includes(error?.name);
        if (last || (timedOut && (!retryTimeout || attempt > 0))) throw error;
      }
      await sleep(wait);
    }
  };
}
