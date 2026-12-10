import {
  CitationSource,
  ExplanationMode,
  FiiDiiSnapshot,
  LiveGroundedStockOverlay,
  MarketBriefSnapshot,
} from '../types';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5-minute fresh TTL
const STALE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24-hour stale-while-error fallback window
const REQUEST_TIMEOUT_MS = 28 * 1000; // 28-second client timeout (>25s server timeout)
const CACHE_PREFIX = 'bq_ai_cache_v1_';
const DEFAULT_MAX_CACHE_ENTRIES = 40;

export interface ApiRequestErrorOptions {
  status?: number;
  isRateLimit?: boolean;
  isOffline?: boolean;
  isTimeout?: boolean;
  isAborted?: boolean;
}

export class ApiRequestError extends Error {
  status: number;
  isRateLimit: boolean;
  isOffline: boolean;
  isTimeout: boolean;
  isAborted: boolean;

  constructor(message: string, options: ApiRequestErrorOptions = {}) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = options.status ?? 0;
    this.isRateLimit = Boolean(options.isRateLimit || this.status === 429);
    this.isOffline = Boolean(options.isOffline);
    this.isTimeout = Boolean(options.isTimeout || this.status === 504);
    this.isAborted = Boolean(options.isAborted);
  }
}

interface CacheEnvelope<T> {
  savedAt: number;
  data: T;
}

interface CacheReadResult<T> {
  data: T;
  ageMs: number;
  isStale: boolean;
}

// Module-level in-flight deduplication map keyed by endpoint + normalized cache key
const inFlight = new Map<string, Promise<unknown>>();

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function shortHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) ^ input.charCodeAt(i);
  }
  return (hash >>> 0).toString(36).slice(0, 8);
}

function readCache<T>(key: string, maxAgeMs = CACHE_TTL_MS): CacheReadResult<T> | null {
  if (!hasStorage()) return null;
  const fullKey = CACHE_PREFIX + key;
  try {
    const raw = localStorage.getItem(fullKey);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt) ||
      parsed.savedAt <= 0 ||
      parsed.data === undefined
    ) {
      localStorage.removeItem(fullKey);
      return null;
    }

    const ageMs = Date.now() - parsed.savedAt;
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs >= STALE_MAX_AGE_MS) {
      localStorage.removeItem(fullKey);
      return null;
    }

    if (ageMs < maxAgeMs) {
      return {
        data: parsed.data as T,
        ageMs,
        isStale: ageMs >= CACHE_TTL_MS,
      };
    }

    return null;
  } catch {
    try {
      localStorage.removeItem(fullKey);
    } catch {
      // Ignore cleanup failures
    }
    return null;
  }
}

export function pruneCache(maxEntries = DEFAULT_MAX_CACHE_ENTRIES, purgeExpiredFresh = false): void {
  if (!hasStorage()) return;
  try {
    const now = Date.now();
    const validEntries: Array<{ key: string; savedAt: number }> = [];

    // Collect keys first so removals don't shift indices
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        keys.push(k);
      }
    }

    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (!raw) {
        localStorage.removeItem(k);
        continue;
      }
      try {
        const parsed = JSON.parse(raw) as Partial<CacheEnvelope<unknown>> | null;
        if (
          !parsed ||
          typeof parsed.savedAt !== 'number' ||
          !Number.isFinite(parsed.savedAt) ||
          parsed.savedAt <= 0
        ) {
          localStorage.removeItem(k);
          continue;
        }
        const ageMs = now - parsed.savedAt;
        const limit = purgeExpiredFresh ? CACHE_TTL_MS : STALE_MAX_AGE_MS;
        if (ageMs < 0 || ageMs >= limit) {
          localStorage.removeItem(k);
          continue;
        }
        validEntries.push({ key: k, savedAt: parsed.savedAt });
      } catch {
        localStorage.removeItem(k);
      }
    }

    if (validEntries.length > maxEntries) {
      validEntries.sort((a, b) => a.savedAt - b.savedAt);
      const excess = validEntries.length - Math.max(0, maxEntries);
      for (let i = 0; i < excess; i++) {
        localStorage.removeItem(validEntries[i].key);
      }
    }
  } catch {
    // Ignore storage enumeration errors
  }
}

function writeCache<T>(key: string, data: T): void {
  if (!hasStorage()) return;
  const fullKey = CACHE_PREFIX + key;
  const serialized = JSON.stringify({ savedAt: Date.now(), data } satisfies CacheEnvelope<T>);

  try {
    pruneCache(DEFAULT_MAX_CACHE_ENTRIES);
    localStorage.setItem(fullKey, serialized);
  } catch {
    // QuotaExceededError protection: evict expired + oldest AI cache entries only (never Paper Portfolio)
    try {
      pruneCache(12, true);
      localStorage.setItem(fullKey, serialized);
    } catch {
      try {
        pruneCache(0, true);
        localStorage.setItem(fullKey, serialized);
      } catch {
        // Skip caching if storage remains full so Paper Portfolio data stays intact
      }
    }
  }
}

export function formatMinutesAgo(timestamp: number): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return 'Recently';
  }
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) {
    return 'Just now';
  }
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) {
    return `${hrs}h ago`;
  }
  return `${Math.floor(hrs / 24)}d ago`;
}

async function postJson<T>(
  url: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    throw new ApiRequestError('Request was cancelled.', { status: 0, isAborted: true });
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiRequestError(
      'You are offline. Local quant indicators and cached market snapshots remain available.',
      { status: 0, isOffline: true }
    );
  }

  const controller = new AbortController();
  let timedOut = false;
  let abortedExternally = false;

  const onExternalAbort = () => {
    abortedExternally = true;
    controller.abort();
  };

  if (signal) {
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (rawText) {
      try {
        const candidate = JSON.parse(rawText);
        if (candidate && typeof candidate === 'object') {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const serverMessage =
        typeof parsed?.error === 'string' && parsed.error.trim().length > 0
          ? parsed.error.trim()
          : res.status === 429
          ? 'Free-tier AI rate limit reached. Please try again in a moment.'
          : res.status === 504
          ? 'AI service timed out. Please retry shortly.'
          : `Request failed with status ${res.status}.`;

      throw new ApiRequestError(serverMessage, {
        status: res.status,
        isRateLimit: res.status === 429,
        isTimeout: res.status === 504,
      });
    }

    if (parsed === null) {
      throw new ApiRequestError('Received an unexpected non-JSON response from the server.', {
        status: res.status,
      });
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof ApiRequestError) {
      throw err;
    }
    if (abortedExternally) {
      throw new ApiRequestError('Request was cancelled.', { status: 0, isAborted: true });
    }
    if (timedOut) {
      throw new ApiRequestError('Live AI request timed out after 28 seconds. Please retry.', {
        status: 504,
        isTimeout: true,
      });
    }
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offlineNow || err instanceof TypeError) {
      throw new ApiRequestError(
        'Network connection failed or offline. Local quant engine remains active.',
        { status: 0, isOffline: true }
      );
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiRequestError('Request was aborted.', { status: 0, isAborted: true });
    }
    throw new ApiRequestError(
      err instanceof Error ? err.message : 'Unexpected request failure.',
      { status: 0 }
    );
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function awaitWithExternalSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new ApiRequestError('Request was cancelled.', { status: 0, isAborted: true }));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new ApiRequestError('Request was cancelled.', { status: 0, isAborted: true }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function runDeduplicated<T>(
  dedupKey: string,
  task: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const existing = inFlight.get(dedupKey) as Promise<T> | undefined;
  if (existing) {
    return awaitWithExternalSignal(existing, signal);
  }

  const created = task().finally(() => {
    inFlight.delete(dedupKey);
  });
  inFlight.set(dedupKey, created);
  return awaitWithExternalSignal(created, signal);
}

function shouldFallbackToStale(err: unknown): boolean {
  return (
    err instanceof ApiRequestError &&
    !err.isAborted &&
    (err.isRateLimit || err.isOffline || err.isTimeout)
  );
}

export async function fetchLiveMarketBrief(
  language: ExplanationMode,
  forceRefresh = false,
  signal?: AbortSignal
): Promise<{ data: MarketBriefSnapshot; fromCache: boolean; isStale?: boolean }> {
  const normalizedLang: ExplanationMode = language === 'Hinglish' ? 'Hinglish' : 'English';
  const cacheKey = `market_brief_${normalizedLang}`;

  if (!forceRefresh) {
    const cached = readCache<MarketBriefSnapshot>(cacheKey, CACHE_TTL_MS);
    if (cached) return { data: cached.data, fromCache: true, isStale: false };
  }

  try {
    const data = await runDeduplicated(
      `/api/ai/market-brief:${cacheKey}`,
      () => postJson<MarketBriefSnapshot>('/api/ai/market-brief', { language: normalizedLang, forceRefresh }),
      signal
    );
    writeCache(cacheKey, data);
    return { data, fromCache: false, isStale: false };
  } catch (err) {
    if (shouldFallbackToStale(err)) {
      const stale = readCache<MarketBriefSnapshot>(cacheKey, STALE_MAX_AGE_MS);
      if (stale) {
        return { data: stale.data, fromCache: true, isStale: true };
      }
    }
    throw err;
  }
}

export async function fetchLiveFiiDii(
  forceRefresh = false,
  signal?: AbortSignal
): Promise<{ data: FiiDiiSnapshot; fromCache: boolean; isStale?: boolean }> {
  const cacheKey = 'fii_dii';

  if (!forceRefresh) {
    const cached = readCache<FiiDiiSnapshot>(cacheKey, CACHE_TTL_MS);
    if (cached) return { data: cached.data, fromCache: true, isStale: false };
  }

  try {
    const data = await runDeduplicated(
      `/api/ai/fii-dii:${cacheKey}`,
      () => postJson<FiiDiiSnapshot>('/api/ai/fii-dii', { forceRefresh }),
      signal
    );
    writeCache(cacheKey, data);
    return { data, fromCache: false, isStale: false };
  } catch (err) {
    if (shouldFallbackToStale(err)) {
      const stale = readCache<FiiDiiSnapshot>(cacheKey, STALE_MAX_AGE_MS);
      if (stale) {
        return { data: stale.data, fromCache: true, isStale: true };
      }
    }
    throw err;
  }
}

export async function fetchLiveStockScan(
  symbol: string,
  companyName: string,
  language: ExplanationMode,
  forceRefresh = false,
  signal?: AbortSignal
): Promise<{ data: LiveGroundedStockOverlay; fromCache: boolean; isStale?: boolean }> {
  const normalizedSymbol = symbol.trim().toUpperCase();
  if (!normalizedSymbol) {
    throw new ApiRequestError('Stock symbol is required for live scan.', { status: 400 });
  }
  const normalizedLang: ExplanationMode = language === 'Hinglish' ? 'Hinglish' : 'English';
  const cacheKey = `stock_${normalizedSymbol}_${normalizedLang}`;

  if (!forceRefresh) {
    const cached = readCache<LiveGroundedStockOverlay>(cacheKey, CACHE_TTL_MS);
    if (cached) return { data: cached.data, fromCache: true, isStale: false };
  }

  try {
    const data = await runDeduplicated(
      `/api/ai/stock-scan:${cacheKey}`,
      () =>
        postJson<LiveGroundedStockOverlay>('/api/ai/stock-scan', {
          symbol: normalizedSymbol,
          companyName: companyName.trim().slice(0, 80),
          language: normalizedLang,
          forceRefresh,
        }),
      signal
    );
    writeCache(cacheKey, data);
    return { data, fromCache: false, isStale: false };
  } catch (err) {
    if (shouldFallbackToStale(err)) {
      const stale = readCache<LiveGroundedStockOverlay>(cacheKey, STALE_MAX_AGE_MS);
      if (stale) {
        return { data: stale.data, fromCache: true, isStale: true };
      }
    }
    throw err;
  }
}

export async function sendAiGuruChat(
  payload: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    context: {
      capital: number;
      style: string;
      riskPct: number;
      language: ExplanationMode;
      activeStockSummary: string;
      topSetupsSummary: string;
      portfolioSummary: string;
    };
  },
  signal?: AbortSignal
): Promise<{
  reply: string;
  sources: CitationSource[];
  modelUsed: string;
  isLiveGrounded?: boolean;
  timestamp: number;
}> {
  const trimmedMessage = payload.message.trim();
  if (!trimmedMessage) {
    throw new ApiRequestError('Please enter a question for BharatQuant AI Guru.', { status: 400 });
  }

  const sanitizedHistory = (Array.isArray(payload.history) ? payload.history : [])
    .slice(-6)
    .map((entry) => ({
      role: entry.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: String(entry.content ?? '').trim().slice(0, 600),
    }))
    .filter((entry) => entry.content.length > 0);

  return postJson(
    '/api/ai/chat',
    {
      message: trimmedMessage.slice(0, 1500),
      history: sanitizedHistory,
      context: payload.context,
    },
    signal
  );
}

export async function fetchFastStockExplanation(
  payload: {
    symbol: string;
    companyName: string;
    price: number;
    score: number;
    verdict: string;
    technicalSummary: string;
    fundamentalSummary: string;
    setupSummary: string;
    language: ExplanationMode;
  },
  forceRefresh = false,
  signal?: AbortSignal
): Promise<{ explanation: string; modelUsed: string; updatedAt: number }> {
  const normalizedSymbol = payload.symbol.trim().toUpperCase();
  if (!normalizedSymbol) {
    throw new ApiRequestError('Stock symbol is required for AI explanation.', { status: 400 });
  }
  const normalizedLang: ExplanationMode = payload.language === 'Hinglish' ? 'Hinglish' : 'English';
  const roundedPrice = Number.isFinite(payload.price) ? Math.round(payload.price) : 0;
  const roundedScore = Number.isFinite(payload.score) ? Math.round(payload.score) : 0;
  const verdictKey = payload.verdict.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const setupHash = shortHash(payload.setupSummary.trim());

  const cacheKey = `explain_${normalizedSymbol}_${normalizedLang}_${verdictKey}_${roundedScore}_${roundedPrice}_${setupHash}`;

  if (!forceRefresh) {
    const cached = readCache<{ explanation: string; modelUsed: string; updatedAt: number }>(
      cacheKey,
      CACHE_TTL_MS
    );
    if (cached) return cached.data;
  }

  const data = await runDeduplicated(
    `/api/ai/explain:${cacheKey}`,
    () =>
      postJson<{ explanation: string; modelUsed: string; updatedAt: number }>('/api/ai/explain', {
        ...payload,
        symbol: normalizedSymbol,
        language: normalizedLang,
      }),
    signal
  );

  writeCache(cacheKey, data);
  return data;
}
