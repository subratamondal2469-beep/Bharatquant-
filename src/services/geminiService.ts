import {
  CitationSource,
  ExplanationMode,
  FiiDiiSnapshot,
  LiveGroundedStockOverlay,
  MarketBriefSnapshot,
} from '../types';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5-minute TTL rate-limit shield
const CACHE_PREFIX = 'bq_ai_cache_v1_';

interface CacheEnvelope<T> {
  savedAt: number;
  data: T;
}

function readCache<T>(key: string): { data: T; ageMs: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    const ageMs = Date.now() - parsed.savedAt;
    if (ageMs < CACHE_TTL_MS) {
      return { data: parsed.data, ageMs };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const envelope: CacheEnvelope<T> = { savedAt: Date.now(), data };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota issues
  }
}

export function formatMinutesAgo(timestamp: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin === 0) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  return `${hrs}h ago`;
}

async function postJson<T>(url: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Request failed with status ${res.status}`);
  }
  return json as T;
}

export async function fetchLiveMarketBrief(
  language: ExplanationMode,
  forceRefresh = false
): Promise<{ data: MarketBriefSnapshot; fromCache: boolean }> {
  const cacheKey = `market_brief_${language}`;
  if (!forceRefresh) {
    const cached = readCache<MarketBriefSnapshot>(cacheKey);
    if (cached) return { data: cached.data, fromCache: true };
  }

  const data = await postJson<MarketBriefSnapshot>('/api/ai/market-brief', { language });
  writeCache(cacheKey, data);
  return { data, fromCache: false };
}

export async function fetchLiveFiiDii(
  forceRefresh = false
): Promise<{ data: FiiDiiSnapshot; fromCache: boolean }> {
  const cacheKey = 'fii_dii';
  if (!forceRefresh) {
    const cached = readCache<FiiDiiSnapshot>(cacheKey);
    if (cached) return { data: cached.data, fromCache: true };
  }

  const data = await postJson<FiiDiiSnapshot>('/api/ai/fii-dii', {});
  writeCache(cacheKey, data);
  return { data, fromCache: false };
}

export async function fetchLiveStockScan(
  symbol: string,
  companyName: string,
  language: ExplanationMode,
  forceRefresh = false
): Promise<{ data: LiveGroundedStockOverlay; fromCache: boolean }> {
  const cacheKey = `stock_${symbol}_${language}`;
  if (!forceRefresh) {
    const cached = readCache<LiveGroundedStockOverlay>(cacheKey);
    if (cached) return { data: cached.data, fromCache: true };
  }

  const data = await postJson<LiveGroundedStockOverlay>('/api/ai/stock-scan', {
    symbol,
    companyName,
    language,
  });
  writeCache(cacheKey, data);
  return { data, fromCache: false };
}

export async function sendAiGuruChat(payload: {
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
}): Promise<{
  reply: string;
  sources: CitationSource[];
  modelUsed: string;
  timestamp: number;
}> {
  return postJson('/api/ai/chat', payload);
}

export async function fetchFastStockExplanation(payload: {
  symbol: string;
  companyName: string;
  price: number;
  score: number;
  verdict: string;
  technicalSummary: string;
  fundamentalSummary: string;
  setupSummary: string;
  language: ExplanationMode;
}): Promise<{ explanation: string; modelUsed: string; updatedAt: number }> {
  const cacheKey = `explain_${payload.symbol}_${payload.language}`;
  const cached = readCache<{ explanation: string; modelUsed: string; updatedAt: number }>(cacheKey);
  if (cached) return cached.data;

  const data = await postJson<{ explanation: string; modelUsed: string; updatedAt: number }>(
    '/api/ai/explain',
    payload
  );
  writeCache(cacheKey, data);
  return data;
}
