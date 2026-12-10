import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GenerateContentResponse, GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MODEL_GROUNDED = 'gemini-4-hydrogen';
const MODEL_FAST = 'gemini-3.5-flash-lite';
const MODEL_FAST_FALLBACK = 'gemini-3.1-flash-lite';

const GEMINI_TIMEOUT_MS = 25_000;
const BRIEF_TTL_MS = 10 * 60 * 1000; // 10 minutes
const FII_DII_TTL_MS = 10 * 60 * 1000; // 10 minutes
const STOCK_SCAN_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FORCE_REFRESH_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_CACHE_ENTRIES = 200;

const NSE_UNIVERSE_TICKERS = [
  'RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'BHARTIARTL',
  'ITC', 'LT', 'BAJFINANCE', 'TMPV', 'TATAMOTORS', 'TATASTEEL', 'SUNPHARMA', 'MARUTI',
  'M&M', 'HAL', 'BEL', 'IRCTC', 'ETERNAL', 'ZOMATO', 'TRENT', 'ADANIENT',
  'ADANIPORTS', 'NTPC', 'POWERGRID', 'COALINDIA', 'ASIANPAINT', 'TITAN',
  'WIPRO', 'AXISBANK', 'KOTAKBANK',
];

const TICKER_REGEX = new RegExp(
  `(?:^|[^A-Z0-9])(${NSE_UNIVERSE_TICKERS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:$|[^A-Z0-9])`,
  'i'
);

// ---------- 1. SINGLETON GEMINI CLIENT ----------

let singletonClient: GoogleGenAI | null = null;
let singletonKey: string | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  if (!singletonClient || singletonKey !== apiKey) {
    singletonClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    singletonKey = apiKey;
  }
  return singletonClient;
}

// ---------- TIMEOUT & ERROR HELPERS ----------

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`AI request timed out after ${Math.round(ms / 1000)} seconds.`);
    this.name = 'TimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms = GEMINI_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getErrorStatusCode(err: unknown): number | null {
  if (typeof err === 'object' && err !== null) {
    const record = err as { status?: unknown; statusCode?: unknown; code?: unknown };
    for (const candidate of [record.status, record.statusCode, record.code]) {
      if (typeof candidate === 'number' && candidate >= 400 && candidate <= 599) {
        return candidate;
      }
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function isGroundingRestrictionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('GEMINI_API_KEY')) {
    return false;
  }
  const code = getErrorStatusCode(err);
  if (code === 400 || code === 403 || code === 429) {
    return true;
  }
  return /PERMISSION_DENIED|RESOURCE_EXHAUSTED|FAILED_PRECONDITION|googleSearch|grounding|quota/i.test(msg);
}

function formatApiError(err: unknown): { status: number; message: string } {
  if (err instanceof TimeoutError) {
    return { status: 504, message: 'AI response timed out after 25 seconds. Please try again.' };
  }
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: 'Gemini API key not configured. Please check Settings > Secrets.' };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'Free-tier AI rate limit reached. Cached & local quant analysis remains active; please retry shortly.' };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'Invalid or unauthorized Gemini API key. Check Settings > Secrets.' };
  }
  return { status: 500, message: `Live AI service temporarily unavailable: ${raw.slice(0, 140)}` };
}

// ---------- 10. FREE-TIER GROUNDING SAFEGUARD & FAST MODEL HELPER ----------

async function generateGroundedWithSafeguard(params: {
  contents: string;
  systemInstruction?: string;
}): Promise<{ response: GenerateContentResponse; isLiveGrounded: boolean }> {
  const ai = getGeminiClient();
  const baseConfig: Record<string, unknown> = {
    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
  };
  if (params.systemInstruction) {
    baseConfig.systemInstruction = params.systemInstruction;
  }

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: MODEL_GROUNDED,
        contents: params.contents,
        config: {
          ...baseConfig,
          tools: [{ googleSearch: {} }],
        },
      })
    );
    return { response, isLiveGrounded: true };
  } catch (err) {
    if (!isGroundingRestrictionError(err)) {
      throw err;
    }
    const fallbackResponse = await withTimeout(
      ai.models.generateContent({
        model: MODEL_GROUNDED,
        contents: params.contents,
        config: baseConfig,
      })
    );
    return { response: fallbackResponse, isLiveGrounded: false };
  }
}

async function generateFastText(params: {
  contents: string;
  systemInstruction?: string;
}): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const ai = getGeminiClient();
  const config = params.systemInstruction ? { systemInstruction: params.systemInstruction } : undefined;
  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: MODEL_FAST,
        contents: params.contents,
        config,
      })
    );
    return { response, modelUsed: MODEL_FAST };
  } catch (err) {
    const code = getErrorStatusCode(err);
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 404 || /NOT_FOUND|is not found|not supported/i.test(msg)) {
      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_FAST_FALLBACK,
          contents: params.contents,
          config,
        })
      );
      return { response, modelUsed: MODEL_FAST_FALLBACK };
    }
    throw err;
  }
}

// ---------- 5. SERVER-SIDE TTL CACHE + IN-FLIGHT DEDUPLICATION ----------

interface CacheEntry<T> {
  data: T;
  cachedAt: number;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function setCacheEntry<T>(key: string, data: T, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES && !responseCache.has(key)) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  const now = Date.now();
  responseCache.set(key, {
    data,
    cachedAt: now,
    expiresAt: now + ttlMs,
  });
}

async function getOrFetchCached<T extends Record<string, unknown>>(params: {
  key: string;
  ttlMs: number;
  forceRefresh: boolean;
  fetcher: () => Promise<T>;
}): Promise<T & { cached: boolean }> {
  const { key, ttlMs, forceRefresh, fetcher } = params;
  const now = Date.now();
  const existing = responseCache.get(key) as CacheEntry<T> | undefined;

  if (existing && now < existing.expiresAt) {
    const withinCooldown = now - existing.cachedAt < FORCE_REFRESH_COOLDOWN_MS;
    if (!forceRefresh || withinCooldown) {
      return { ...existing.data, cached: true };
    }
  }

  const pending = inFlightRequests.get(key) as Promise<T> | undefined;
  if (pending) {
    const data = await pending;
    return { ...data, cached: false };
  }

  const run = fetcher()
    .then((data) => {
      setCacheEntry(key, data, ttlMs);
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, run);
  const data = await run;
  return { ...data, cached: false };
}

// ---------- 2. SAFE CITATION EXTRACTOR ----------

interface Citation {
  title: string;
  uri: string;
}

function extractCitations(response: unknown): Citation[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const citations: Citation[] = [];

  for (const chunk of chunks) {
    const rawUri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
    if (!rawUri) continue;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUri);
    } catch {
      continue;
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      continue;
    }

    const normalizedUri = parsedUrl.toString();
    if (seen.has(normalizedUri)) continue;
    seen.add(normalizedUri);

    const safeTitle =
      typeof chunk?.web?.title === 'string' && chunk.web.title.trim().length > 0
        ? chunk.web.title.trim().slice(0, 120)
        : parsedUrl.hostname.replace(/^www\./, '');

    citations.push({
      uri: normalizedUri,
      title: safeTitle,
    });

    if (citations.length >= 6) break;
  }
  return citations;
}

// ---------- 3 & 6. INDIAN NUMBER PARSER & CLEAN JSON PARSER ----------

function parseIndianNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;

  let cleaned = val.trim();
  if (!cleaned) return null;

  // Handle accounting negatives like "(1,250.5 Cr)"
  let isNegative = false;
  if (/^\(.*\)$/.test(cleaned)) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Normalize unicode minus/en-dash/em-dash to ASCII hyphen
  cleaned = cleaned.replace(/[−–—]/g, '-');

  // Remove currency symbols, Cr/Crore/Lakh labels, percent signs, commas, spaces
  cleaned = cleaned
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/\b(?:crores?|cr\.?|lakhs?|lacs?)\b/gi, '')
    .replace(/[%,\s]/g, '');

  const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)/);
  if (!match) return null;

  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  return isNegative && num > 0 ? -num : num;
}

function extractBalancedJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function parseJsonFromText<T extends Record<string, unknown>>(raw: string): T | null {
  if (!raw || typeof raw !== 'string') return null;

  // 1. Try fenced ```json ... ``` or ``` ... ``` blocks first
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(raw)) !== null) {
    const block = match[1].trim();
    try {
      const parsed = JSON.parse(block);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as T;
      }
    } catch {
      const balanced = extractBalancedJsonObject(block);
      if (balanced) {
        try {
          const parsed = JSON.parse(balanced);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as T;
          }
        } catch {
          // continue checking
        }
      }
    }
  }

  // 2. Try raw trimmed string directly
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as T;
    }
  } catch {
    // continue
  }

  // 3. Extract balanced JSON object slice
  const balanced = extractBalancedJsonObject(trimmed);
  if (balanced) {
    try {
      const parsed = JSON.parse(balanced);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as T;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function sanitizeProseField(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\u200B/g, '')
    .trim();
  if (!cleaned) return null;
  // Never leak raw JSON syntax into user-facing summary/headline fields
  if (
    cleaned.startsWith('{') ||
    cleaned.startsWith('[') ||
    /"(?:headline|liveSummary|fiiNetCr|diiNetCr|livePrice|keyDrivers)"\s*:/i.test(cleaned)
  ) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}

function capString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/\u200B/g, '').trim().slice(0, maxLen);
}

// ---------- 7. CHAT ROUTING CLASSIFIER ----------

function shouldUseLiveSearchForChat(message: string): boolean {
  const lower = message.toLowerCase();

  // Pure conceptual, educational, portfolio-audit, or local universe setup queries -> MODEL_FAST
  const isPureLocalConceptOrAudit =
    /(?:explain|what is|define|hinglish|difference between|how does|audit my|review my|paper portfolio|diversification|position siz|risk.?reward|stop.?loss|delivery %|for \d+\s*(?:days|weeks|months)|top \d+\s*nse setups)/i.test(
      lower
    );

  // Explicit real-time market / news / earnings / live macro triggers -> MODEL_GROUNDED + googleSearch
  const hasExplicitLiveTrigger =
    /\b(?:today|today's|latest|live|current|now|breaking|news|headline|update|quarter|q1|q2|q3|q4|earnings|results|dividend|board meeting|rbi|fed|fii|dii|nifty|sensex|bank nifty|gift nifty|ipo|budget|inflation|cpi|crude)\b/i.test(
      lower
    );

  if (hasExplicitLiveTrigger) {
    return true;
  }

  if (isPureLocalConceptOrAudit) {
    return false;
  }

  // Mentioning any of the 30 NSE tickers with a price/catalyst question triggers live search
  if (TICKER_REGEX.test(message) && /\b(?:price|cmp|ltp|news|why|fall|fell|rally|surge|drop|target|brokerage|view|outlook)\b/i.test(lower)) {
    return true;
  }

  return false;
}

// ---------- SERVER SETUP ----------

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 9. Health Check Endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // 1. Live Grounded Daily Dalal Street Market Brief (10-min server cache + dedup + grounding safeguard)
  app.post('/api/ai/market-brief', async (req, res) => {
    try {
      const languageKey = req.body?.language === 'Hinglish' ? 'Hinglish' : 'English';
      const languagePrompt = languageKey === 'Hinglish' ? 'Simple Hinglish' : 'clear, crisp English';
      const forceRefresh = Boolean(req.body?.forceRefresh);

      const result = await getOrFetchCached({
        key: `market-brief:${languageKey}`,
        ttlMs: BRIEF_TTL_MS,
        forceRefresh,
        fetcher: async () => {
          const prompt = `Search for today's or the latest trading session's Indian stock market update (NIFTY 50, BSE SENSEX, BANK NIFTY, top sectoral gainers/losers on NSE, FII/DII flows, and key global/RBI macro cues).
Respond ONLY with a valid JSON object (no markdown fences) matching this exact structure:
{
  "headline": "Short punchy 8-12 word headline about today's Dalal Street session",
  "summary": "2-3 concise sentences summarizing NIFTY 50 & SENSEX movement in ${languagePrompt}. Never guarantee profits.",
  "niftyDriver": "1 crisp sentence on top index/stock drivers",
  "sectorFocus": "1 crisp sentence on leading & lagging NSE sectors",
  "globalRbiCues": "1 crisp sentence on RBI, India VIX, crude, or global cues"
}`;

          const { response, isLiveGrounded } = await generateGroundedWithSafeguard({ contents: prompt });
          const text = response.text ?? '';
          const sources = isLiveGrounded ? extractCitations(response) : [];
          const parsed = parseJsonFromText<Record<string, unknown>>(text);

          const summary =
            sanitizeProseField(parsed?.summary, 520) ||
            sanitizeProseField(text, 420);

          if (!summary) {
            throw Object.assign(
              new Error('Unable to parse structured Dalal Street market brief from AI response.'),
              { statusCode: 502 }
            );
          }

          return {
            headline: sanitizeProseField(parsed?.headline, 140) || 'Dalal Street Market Brief',
            summary,
            niftyDriver:
              sanitizeProseField(parsed?.niftyDriver, 240) ||
              'See summary and linked sources for key NIFTY 50 and SENSEX movers.',
            sectorFocus:
              sanitizeProseField(parsed?.sectorFocus, 240) ||
              'Sectoral rotation active across Banking, IT, Energy, and PSU segments.',
            globalRbiCues:
              sanitizeProseField(parsed?.globalRbiCues, 240) ||
              'Monitor RBI commentary, US Treasury yields, and India VIX levels.',
            sources,
            updatedAt: Date.now(),
            isLiveGrounded,
            modelUsed: MODEL_GROUNDED,
          };
        },
      });

      res.json(result);
    } catch (err) {
      const code = getErrorStatusCode(err);
      if (code === 502) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Invalid AI response format.' });
        return;
      }
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Live Grounded FII vs DII Net Cash Flow (No fake hardcoded fallback numbers)
  app.post('/api/ai/fii-dii', async (req, res) => {
    try {
      const forceRefresh = Boolean(req.body?.forceRefresh);

      const result = await getOrFetchCached({
        key: 'fii-dii',
        ttlMs: FII_DII_TTL_MS,
        forceRefresh,
        fetcher: async () => {
          const prompt = `Search for the latest NSE provisional FII and DII net cash market buy/sell activity in Indian Rupees Crores (₹ Cr).
Respond ONLY with a valid JSON object (no markdown fences):
{
  "dateLabel": "e.g. NSE Cash Provisional · DD MMM YYYY",
  "fiiNetCr": -1250.5,
  "diiNetCr": 2410.2,
  "interpretation": "1-2 concise educational sentences explaining what this net FII + DII institutional balance implies for Indian equities."
}
Make sure fiiNetCr and diiNetCr are plain numbers in Crores (negative for net selling, positive for net buying).`;

          const { response, isLiveGrounded } = await generateGroundedWithSafeguard({ contents: prompt });
          const text = response.text ?? '';
          const sources = isLiveGrounded ? extractCitations(response) : [];
          const parsed = parseJsonFromText<Record<string, unknown>>(text);

          const fiiNetCr = parseIndianNumber(parsed?.fiiNetCr);
          const diiNetCr = parseIndianNumber(parsed?.diiNetCr);

          if (fiiNetCr === null || diiNetCr === null) {
            throw Object.assign(
              new Error('Could not verify valid FII/DII cash flow numbers from live search. Retaining existing figures; please retry shortly.'),
              { statusCode: 502 }
            );
          }

          const interpretation =
            sanitizeProseField(parsed?.interpretation, 320) ||
            (fiiNetCr + diiNetCr >= 0
              ? 'Net institutional cash flow remains positive, providing domestic liquidity support to Indian equities.'
              : 'Combined institutional flows reflect net cash outflows; stay selective and manage position sizing carefully.');

          return {
            dateLabel:
              sanitizeProseField(parsed?.dateLabel, 80) ||
              (isLiveGrounded ? 'Latest NSE FII/DII Cash Data (Live Search)' : 'NSE FII/DII Institutional Estimate'),
            fiiNetCr: Number(fiiNetCr.toFixed(2)),
            diiNetCr: Number(diiNetCr.toFixed(2)),
            interpretation,
            sources,
            updatedAt: Date.now(),
            isLiveGrounded,
            modelUsed: MODEL_GROUNDED,
          };
        },
      });

      res.json(result);
    } catch (err) {
      const code = getErrorStatusCode(err);
      if (code === 502) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to verify FII/DII numbers.' });
        return;
      }
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Live Grounded NSE Stock Price Context & News Sentiment Scan (with structured livePrice & dayChangePct)
  app.post('/api/ai/stock-scan', async (req, res) => {
    try {
      const symbol = capString(req.body?.symbol, 20).toUpperCase().replace(/[^A-Z0-9&.-]/g, '');
      const companyName = capString(req.body?.companyName, 80, symbol);
      const languageKey = req.body?.language === 'Hinglish' ? 'Hinglish' : 'English';
      const languagePrompt = languageKey === 'Hinglish' ? 'Simple Hinglish' : 'clear English';
      const forceRefresh = Boolean(req.body?.forceRefresh);

      if (!symbol) {
        res.status(400).json({ error: 'Stock symbol is required.' });
        return;
      }

      const result = await getOrFetchCached({
        key: `stock-scan:${symbol}:${languageKey}`,
        ttlMs: STOCK_SCAN_TTL_MS,
        forceRefresh,
        fetcher: async () => {
          const prompt = `Search for the latest NSE share price, day % change, recent corporate announcements, quarterly earnings, brokerage commentary, and news catalysts for Indian stock ${symbol} (${companyName} NSE).
Respond ONLY with a valid JSON object (no markdown fences):
{
  "livePrice": 1320.5,
  "dayChangePct": 1.25,
  "livePriceNote": "e.g. Trading near ₹1,320.50 on NSE (latest available market quote)",
  "liveSummary": "2-3 concise educational sentences summarizing latest news & price context in ${languagePrompt}. Frame objectively without guaranteeing profits.",
  "sentiment": "Bullish" | "Neutral" | "Bearish",
  "keyDrivers": ["Short driver 1", "Short driver 2", "Short driver 3"]
}
Set livePrice or dayChangePct to null if an exact quote cannot be verified.`;

          const { response, isLiveGrounded } = await generateGroundedWithSafeguard({ contents: prompt });
          const text = response.text ?? '';
          const sources = isLiveGrounded ? extractCitations(response) : [];
          const parsed = parseJsonFromText<Record<string, unknown>>(text);

          const liveSummary =
            sanitizeProseField(parsed?.liveSummary, 460) ||
            sanitizeProseField(text, 380);

          if (!liveSummary) {
            throw Object.assign(
              new Error(`Could not parse structured live news summary for ${symbol}. Please retry shortly.`),
              { statusCode: 502 }
            );
          }

          const parsedPrice = parseIndianNumber(parsed?.livePrice);
          const livePrice = parsedPrice !== null && parsedPrice > 0 && parsedPrice < 1_000_000 ? Number(parsedPrice.toFixed(2)) : null;

          const parsedPct = parseIndianNumber(parsed?.dayChangePct);
          const dayChangePct = parsedPct !== null && Math.abs(parsedPct) <= 50 ? Number(parsedPct.toFixed(2)) : null;

          const sentimentRaw = parsed?.sentiment;
          const sentiment: 'Bullish' | 'Neutral' | 'Bearish' =
            sentimentRaw === 'Bullish' || sentimentRaw === 'Bearish' ? sentimentRaw : 'Neutral';
          const sentimentDelta = sentiment === 'Bullish' ? 7 : sentiment === 'Bearish' ? -7 : 0;

          const rawDrivers = Array.isArray(parsed?.keyDrivers) ? parsed.keyDrivers : [];
          const keyDrivers = rawDrivers
            .map((d) => sanitizeProseField(d, 160))
            .filter((d): d is string => Boolean(d))
            .slice(0, 4);

          return {
            symbol,
            livePrice,
            dayChangePct,
            livePriceNote:
              sanitizeProseField(parsed?.livePriceNote, 160) ||
              (livePrice !== null
                ? `Latest NSE quote near ₹${livePrice.toLocaleString('en-IN')}`
                : `Latest NSE market check completed for ${symbol}`),
            liveSummary,
            sentiment,
            sentimentDelta,
            keyDrivers:
              keyDrivers.length > 0
                ? keyDrivers
                : ['Recent NSE corporate announcements & market triggers reviewed'],
            sources,
            updatedAt: Date.now(),
            isLiveGrounded,
            modelUsed: MODEL_GROUNDED,
          };
        },
      });

      res.json(result);
    } catch (err) {
      const code = getErrorStatusCode(err);
      if (code === 502) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to parse stock scan.' });
        return;
      }
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. AI Guru Copilot Chat (Smart Grounding Routing + Input Caps + Free-Tier Safeguard)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const message = capString(req.body?.message, 1500);
      if (!message) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
      const rawCtx = typeof req.body?.context === 'object' && req.body.context !== null ? req.body.context : {};

      const capitalNum = Number(rawCtx.capital);
      const safeCapital = Number.isFinite(capitalNum) && capitalNum >= 1000 && capitalNum <= 50_000_000 ? capitalNum : 50000;
      const riskNum = Number(rawCtx.riskPct);
      const safeRiskPct = Number.isFinite(riskNum) && riskNum >= 0.5 && riskNum <= 10 ? riskNum : 2;
      const safeStyle = capString(rawCtx.style, 32, 'Swing');
      const language =
        rawCtx.language === 'Hinglish'
          ? 'Simple Hinglish (conversational Hindi-English blend easy for Indian beginners)'
          : 'clear, institutional-grade English';
      const activeStockSummary = capString(rawCtx.activeStockSummary, 400, 'None');
      const topSetupsSummary = capString(rawCtx.topSetupsSummary, 900, 'Not provided');
      const portfolioSummary = capString(rawCtx.portfolioSummary, 900, 'No open positions yet');

      const useLiveSearch = shouldUseLiveSearchForChat(message);

      const systemInstruction = `You are BharatQuant AI Guru — an educational Indian Stock Market (NSE/BSE) Quantitative Research & Trade Copilot.
Strict Rules:
1. Respond in ${language}. Keep formatting super scannable with short paragraphs and bullet points.
2. NEVER guarantee profits or give SEBI-registered investment advice. Frame every setup as probability-based AI Confluence educational analysis with strict Stop-Loss discipline.
3. Always use Indian Rupee formatting (₹1,00,000, ₹15,000, ₹ Cr).
4. Whenever referencing stocks from the user's NSE Universe, mention their exact NSE ticker in ALL CAPS (e.g. RELIANCE, HDFCBANK, HAL, BEL, ICICIBANK, TMPV, SBIN, M&M, TRENT, ETERNAL, TCS, INFY, SUNPHARMA) so the UI renders interactive Mini Stock Setup Cards automatically.
5. Current User Context:
   - Capital: ₹${safeCapital.toLocaleString('en-IN')} | Style: ${safeStyle} | Max Risk/Trade: ${safeRiskPct}%
   - Active Stock in Analyzer: ${activeStockSummary}
   - Top High-Confluence Setups Right Now: ${topSetupsSummary}
   - Paper Portfolio Summary: ${portfolioSummary}`;

      const transcript = rawHistory
        .map((m: { role?: unknown; content?: unknown }) => {
          const roleLabel = m?.role === 'user' ? 'User' : 'AI Guru';
          const content = capString(m?.content, 500);
          return content ? `${roleLabel}: ${content}` : '';
        })
        .filter(Boolean)
        .join('\n');

      const fullPrompt = transcript ? `${transcript}\nUser: ${message}` : message;

      let replyText = '';
      let sources: Citation[] = [];
      let modelUsed = MODEL_FAST;
      let isLiveGrounded = false;

      if (useLiveSearch) {
        const grounded = await generateGroundedWithSafeguard({
          contents: fullPrompt,
          systemInstruction,
        });
        replyText = grounded.response.text?.trim() || '';
        isLiveGrounded = grounded.isLiveGrounded;
        sources = isLiveGrounded ? extractCitations(grounded.response) : [];
        modelUsed = MODEL_GROUNDED;
      } else {
        const fast = await generateFastText({
          contents: fullPrompt,
          systemInstruction,
        });
        replyText = fast.response.text?.trim() || '';
        modelUsed = fast.modelUsed;
        isLiveGrounded = false;
      }

      res.json({
        reply: replyText || 'I could not generate an analysis right now. Please try rephrasing your question.',
        sources,
        modelUsed,
        isLiveGrounded,
        timestamp: Date.now(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Fast Beginner / Hinglish Stock Explainer (Validated, Capped, 25s Timeout)
  app.post('/api/ai/explain', async (req, res) => {
    try {
      const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
      const symbol = capString(body.symbol, 20).toUpperCase().replace(/[^A-Z0-9&.-]/g, '');

      if (!symbol) {
        res.status(400).json({ error: 'Stock symbol is required.' });
        return;
      }

      const companyName = capString(body.companyName, 80, symbol);
      const price = parseIndianNumber(body.price);
      const score = parseIndianNumber(body.score);
      const verdict = capString(body.verdict, 40, 'NEUTRAL');
      const technicalSummary = capString(body.technicalSummary, 600, 'Not provided');
      const fundamentalSummary = capString(body.fundamentalSummary, 600, 'Not provided');
      const setupSummary = capString(body.setupSummary, 600, 'Not provided');
      const language = body.language === 'Hinglish' ? 'Hinglish' : 'English';

      const langPrompt =
        language === 'Hinglish'
          ? 'Explain in super friendly Simple Hinglish (Hindi written in English script, like a smart Indian trader mentor explaining to a friend).'
          : 'Explain in crisp, jargon-free beginner English.';

      const prompt = `${langPrompt}
Summarize why ${symbol} (${companyName}) currently has an AI Confluence Score of ${score ?? 'N/A'}/100 (${verdict})${price !== null ? ` at ₹${price}` : ''}.
Technical data: ${technicalSummary}
Fundamental data: ${fundamentalSummary}
Trade Setup: ${setupSummary}

Give 3 concise bullet points: (1) What the chart & volume say, (2) What Indian fundamentals say, (3) How to manage risk safely. Keep under 120 words. Never promise guaranteed returns.`;

      const { response, modelUsed } = await generateFastText({ contents: prompt });

      res.json({
        explanation: response.text?.trim() || 'Unable to generate explanation right now.',
        modelUsed,
        updatedAt: Date.now(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 9. Explicit /api 404 JSON catch-all before Vite / SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    // Express 4 & 5 compatible SPA fallback middleware
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BharatQuant AI server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start BharatQuant AI server:', err);
  process.exit(1);
});
