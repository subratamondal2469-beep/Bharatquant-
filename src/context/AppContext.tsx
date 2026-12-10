import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createInitialFiiDii,
  createInitialMarketBrief,
  INITIAL_BENCHMARKS,
  NSE_UNIVERSE,
} from '../data/nseUniverse';
import {
  calculateIndianTradeCharges,
  computeAllIndicators,
  computeConfluenceAnalysis,
  formatINR,
  generateOHLCVCandles,
} from '../engine/quantMath';
import {
  BenchmarkIndex,
  ChatMessage,
  CitationSource,
  ClosedTrade,
  ComputedStock,
  CustomAlert,
  ExplanationMode,
  FiiDiiSnapshot,
  LiveGroundedStockOverlay,
  MarketBriefSnapshot,
  PaperPosition,
  RiskLevel,
  SectorName,
  StockSeed,
  ThemeMode,
  ToastItem,
  TradingStyle,
  UserProfile,
  WorkspaceTab,
} from '../types';

const STORAGE_KEY = 'bharatquant_ai_state_v1';

const NSE_SEED_MAP: Record<string, StockSeed> = Object.fromEntries(
  NSE_UNIVERSE.map((s) => [s.symbol, s])
);

const VALID_STYLES = new Set<TradingStyle>(['Intraday', 'Swing', 'Positional', 'Long-Term']);
const VALID_RISKS = new Set<RiskLevel>([1, 2, 3]);
const VALID_LANGUAGES = new Set<ExplanationMode>(['English', 'Hinglish']);
const VALID_TRADE_TYPES = new Set<'Delivery' | 'Intraday'>(['Delivery', 'Intraday']);
const VALID_EXIT_REASONS = new Set<ClosedTrade['exitReason']>([
  'Manual Square Off',
  'Target Hit (Auto)',
  'Stop-Loss Hit (Auto)',
]);
const VALID_ALERT_TYPES = new Set<CustomAlert['type']>(['PRICE_ABOVE', 'PRICE_BELOW', 'SCORE_ABOVE']);
const VALID_SENTIMENTS = new Set<LiveGroundedStockOverlay['sentiment']>(['Bullish', 'Neutral', 'Bearish']);

interface PersistedState {
  theme: ThemeMode;
  profile: UserProfile;
  paperCash: number;
  startingCash: number;
  positions: PaperPosition[];
  closedTrades: ClosedTrade[];
  watchlist: string[];
  alerts: CustomAlert[];
  liveOverlays: Record<string, LiveGroundedStockOverlay>;
  fiiDii: FiiDiiSnapshot;
  marketBrief: MarketBriefSnapshot;
  chatMessages: ChatMessage[];
  completedLessons: string[];
}

const DEFAULT_PROFILE: UserProfile = {
  capital: 50000,
  style: 'Swing',
  riskPct: 2,
  language: 'English',
};

const DEFAULT_WATCHLIST = ['RELIANCE', 'HAL', 'ICICIBANK', 'BEL', 'TCS', 'TMPV'];

function normalizeSymbolAlias(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  return clean === 'TATAMOTORS' ? 'TMPV' : clean;
}

function createDefaultPositions(): PaperPosition[] {
  const now = Date.now();
  return [
    {
      id: 'pos-demo-hal',
      symbol: 'HAL',
      name: 'Hindustan Aeronautics Ltd',
      tradeType: 'Delivery',
      qty: 5,
      entryPrice: 4465.0,
      stopLoss: 4290.0,
      target: 4860.0,
      autoTrigger: true,
      openedAt: now - 1000 * 60 * 60 * 48,
      setupScore: 86,
    },
    {
      id: 'pos-demo-icici',
      symbol: 'ICICIBANK',
      name: 'ICICI Bank Ltd',
      tradeType: 'Delivery',
      qty: 15,
      entryPrice: 1288.5,
      stopLoss: 1245.0,
      target: 1385.0,
      autoTrigger: true,
      openedAt: now - 1000 * 60 * 60 * 24,
      setupScore: 84,
    },
  ];
}

function createDefaultClosedTrades(): ClosedTrade[] {
  const now = Date.now();
  return [
    {
      id: 'cl-demo-1',
      symbol: 'BEL',
      name: 'Bharat Electronics Ltd',
      tradeType: 'Delivery',
      qty: 60,
      entryPrice: 288.0,
      exitPrice: 309.5,
      grossPnl: 1290,
      charges: 39.2,
      netPnl: 1250.8,
      pnlPct: 7.24,
      exitReason: 'Target Hit (Auto)',
      openedAt: now - 1000 * 60 * 60 * 140,
      closedAt: now - 1000 * 60 * 60 * 36,
      note: 'Clean 2.2x volume breakout above EMA 20 with strong Defence PSU momentum.',
    },
    {
      id: 'cl-demo-2',
      symbol: 'SBIN',
      name: 'State Bank of India',
      tradeType: 'Intraday',
      qty: 40,
      entryPrice: 848.0,
      exitPrice: 836.5,
      grossPnl: -460,
      charges: 51.8,
      netPnl: -511.8,
      pnlPct: -1.51,
      exitReason: 'Stop-Loss Hit (Auto)',
      openedAt: now - 1000 * 60 * 60 * 96,
      closedAt: now - 1000 * 60 * 60 * 92,
      note: 'Honored strict Stop-Loss quickly; avoided averaging down into intraday chop.',
    },
  ];
}

function createDefaultAlerts(): CustomAlert[] {
  const now = Date.now();
  return [
    {
      id: 'al-demo-1',
      symbol: 'SBIN',
      type: 'PRICE_ABOVE',
      threshold: 865,
      active: true,
      triggered: false,
      createdAt: now - 1000 * 60 * 60 * 12,
    },
    {
      id: 'al-demo-2',
      symbol: 'RELIANCE',
      type: 'SCORE_ABOVE',
      threshold: 80,
      active: true,
      triggered: false,
      createdAt: now - 1000 * 60 * 60 * 6,
    },
  ];
}

function createDefaultChat(): ChatMessage[] {
  return [
    {
      id: 'welcome-guru',
      role: 'assistant',
      content:
        'Namaste! I am **BharatQuant AI Guru** — your free Indian Stock Market (NSE/BSE) research & trade copilot.\n\nI can scan our 30-stock NSE confluence universe for your exact ₹ capital & risk profile, fetch **live Google Search market news** with citations, audit your Paper Portfolio, or explain technicals in simple Hinglish.\n\nPick a starter prompt below or ask me anything about Dalal Street!',
      mentionedSymbols: ['HAL', 'ICICIBANK', 'RELIANCE'],
      timestamp: Date.now(),
    },
  ];
}

function createDefaultPersistedState(): PersistedState {
  const positions = createDefaultPositions();
  const closedTrades = createDefaultClosedTrades();
  const investedDemo = positions.reduce((s, p) => s + p.qty * p.entryPrice, 0);
  const realizedDemo = closedTrades.reduce((s, t) => s + t.netPnl, 0);
  return {
    theme: 'dark',
    profile: { ...DEFAULT_PROFILE },
    startingCash: 100000,
    paperCash: Number((100000 - investedDemo + realizedDemo).toFixed(2)),
    positions,
    closedTrades,
    watchlist: [...DEFAULT_WATCHLIST],
    alerts: createDefaultAlerts(),
    liveOverlays: {},
    fiiDii: createInitialFiiDii(),
    marketBrief: createInitialMarketBrief(),
    chatMessages: createDefaultChat(),
    completedLessons: [],
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeCitations(raw: unknown): CitationSource[] {
  if (!Array.isArray(raw)) return [];
  const out: CitationSource[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const uri = typeof item.uri === 'string' ? item.uri.trim() : '';
    if (title && (uri.startsWith('https://') || uri.startsWith('http://'))) {
      out.push({ title, uri });
    }
  }
  return out;
}

function sanitizeProfile(raw: unknown, fallback: UserProfile): UserProfile {
  if (!isPlainObject(raw)) return { ...fallback };
  const capital =
    isFiniteNum(raw.capital) && raw.capital >= 1000 && raw.capital <= 100000000
      ? Math.round(raw.capital)
      : fallback.capital;
  const style =
    typeof raw.style === 'string' && VALID_STYLES.has(raw.style as TradingStyle)
      ? (raw.style as TradingStyle)
      : fallback.style;
  const riskPct =
    isFiniteNum(raw.riskPct) && VALID_RISKS.has(raw.riskPct as RiskLevel)
      ? (raw.riskPct as RiskLevel)
      : fallback.riskPct;
  const language =
    typeof raw.language === 'string' && VALID_LANGUAGES.has(raw.language as ExplanationMode)
      ? (raw.language as ExplanationMode)
      : fallback.language;
  return { capital, style, riskPct, language };
}

function sanitizePosition(raw: unknown): PaperPosition | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const symbol = typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  const seed = NSE_SEED_MAP[symbol];
  if (!id || !seed) return null;
  const tradeType =
    typeof raw.tradeType === 'string' && VALID_TRADE_TYPES.has(raw.tradeType as 'Delivery' | 'Intraday')
      ? (raw.tradeType as 'Delivery' | 'Intraday')
      : 'Delivery';
  const qty = isFiniteNum(raw.qty) ? Math.floor(raw.qty) : 0;
  const entryPrice = isFiniteNum(raw.entryPrice) ? raw.entryPrice : 0;
  if (qty <= 0 || entryPrice <= 0) return null;
  const stopLoss = isFiniteNum(raw.stopLoss) && raw.stopLoss >= 0 ? Number(raw.stopLoss.toFixed(2)) : 0;
  const target = isFiniteNum(raw.target) && raw.target >= 0 ? Number(raw.target.toFixed(2)) : 0;
  return {
    id,
    symbol,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : seed.name,
    tradeType,
    qty,
    entryPrice: Number(entryPrice.toFixed(2)),
    stopLoss,
    target,
    autoTrigger: typeof raw.autoTrigger === 'boolean' ? raw.autoTrigger : true,
    openedAt: isFiniteNum(raw.openedAt) && raw.openedAt > 0 ? raw.openedAt : Date.now(),
    setupScore: isFiniteNum(raw.setupScore) ? Math.max(0, Math.min(100, Math.round(raw.setupScore))) : 50,
  };
}

function sanitizeClosedTrade(raw: unknown): ClosedTrade | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const symbol = typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  const seed = NSE_SEED_MAP[symbol];
  if (!id || !symbol) return null;
  const qty = isFiniteNum(raw.qty) ? Math.floor(raw.qty) : 0;
  const entryPrice = isFiniteNum(raw.entryPrice) ? raw.entryPrice : 0;
  const exitPrice = isFiniteNum(raw.exitPrice) ? raw.exitPrice : 0;
  if (qty <= 0 || entryPrice <= 0 || exitPrice <= 0) return null;
  const tradeType =
    typeof raw.tradeType === 'string' && VALID_TRADE_TYPES.has(raw.tradeType as 'Delivery' | 'Intraday')
      ? (raw.tradeType as 'Delivery' | 'Intraday')
      : 'Delivery';
  const exitReason =
    typeof raw.exitReason === 'string' && VALID_EXIT_REASONS.has(raw.exitReason as ClosedTrade['exitReason'])
      ? (raw.exitReason as ClosedTrade['exitReason'])
      : 'Manual Square Off';
  const grossPnl = isFiniteNum(raw.grossPnl) ? raw.grossPnl : Number(((exitPrice - entryPrice) * qty).toFixed(2));
  const charges = isFiniteNum(raw.charges) && raw.charges >= 0 ? raw.charges : 0;
  const netPnl = isFiniteNum(raw.netPnl) ? raw.netPnl : Number((grossPnl - charges).toFixed(2));
  const invested = qty * entryPrice;
  const pnlPct = isFiniteNum(raw.pnlPct)
    ? raw.pnlPct
    : invested > 0
      ? Number(((netPnl / invested) * 100).toFixed(2))
      : 0;
  const now = Date.now();
  return {
    id,
    symbol,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : seed?.name ?? symbol,
    tradeType,
    qty,
    entryPrice: Number(entryPrice.toFixed(2)),
    exitPrice: Number(exitPrice.toFixed(2)),
    grossPnl: Number(grossPnl.toFixed(2)),
    charges: Number(charges.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    pnlPct: Number(pnlPct.toFixed(2)),
    exitReason,
    openedAt: isFiniteNum(raw.openedAt) && raw.openedAt > 0 ? raw.openedAt : now,
    closedAt: isFiniteNum(raw.closedAt) && raw.closedAt > 0 ? raw.closedAt : now,
    note: typeof raw.note === 'string' ? raw.note : '',
  };
}

function sanitizeAlert(raw: unknown): CustomAlert | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const symbol = typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  if (!id || !NSE_SEED_MAP[symbol]) return null;
  if (typeof raw.type !== 'string' || !VALID_ALERT_TYPES.has(raw.type as CustomAlert['type'])) return null;
  const type = raw.type as CustomAlert['type'];
  if (!isFiniteNum(raw.threshold) || raw.threshold <= 0) return null;
  if (type === 'SCORE_ABOVE' && (raw.threshold < 1 || raw.threshold > 100)) return null;
  return {
    id,
    symbol,
    type,
    threshold: raw.threshold,
    active: typeof raw.active === 'boolean' ? raw.active : true,
    triggered: typeof raw.triggered === 'boolean' ? raw.triggered : false,
    triggeredAt: isFiniteNum(raw.triggeredAt) && raw.triggeredAt > 0 ? raw.triggeredAt : undefined,
    createdAt: isFiniteNum(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : Date.now(),
  };
}

function sanitizeLiveOverlay(key: string, raw: unknown): LiveGroundedStockOverlay | null {
  if (!isPlainObject(raw)) return null;
  const symbol = (typeof raw.symbol === 'string' ? raw.symbol : key).trim().toUpperCase();
  if (!NSE_SEED_MAP[symbol]) return null;
  const liveSummary = typeof raw.liveSummary === 'string' ? raw.liveSummary.trim() : '';
  if (!liveSummary) return null;
  const sentiment =
    typeof raw.sentiment === 'string' && VALID_SENTIMENTS.has(raw.sentiment as LiveGroundedStockOverlay['sentiment'])
      ? (raw.sentiment as LiveGroundedStockOverlay['sentiment'])
      : 'Neutral';
  const sentimentDelta = isFiniteNum(raw.sentimentDelta)
    ? Math.max(-8, Math.min(8, Math.round(raw.sentimentDelta)))
    : 0;
  const livePrice =
    isFiniteNum(raw.livePrice) && raw.livePrice > 0 ? Number(raw.livePrice.toFixed(2)) : null;
  const dayChangePct = isFiniteNum(raw.dayChangePct) ? Number(raw.dayChangePct.toFixed(2)) : null;
  const keyDrivers = Array.isArray(raw.keyDrivers)
    ? raw.keyDrivers.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).slice(0, 8)
    : [];
  return {
    symbol,
    livePrice,
    dayChangePct,
    liveSummary,
    livePriceNote: typeof raw.livePriceNote === 'string' ? raw.livePriceNote : undefined,
    sentiment,
    sentimentDelta,
    keyDrivers,
    sources: sanitizeCitations(raw.sources),
    updatedAt: isFiniteNum(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : Date.now(),
    isLiveGrounded: typeof raw.isLiveGrounded === 'boolean' ? raw.isLiveGrounded : undefined,
    isGrounded: typeof raw.isGrounded === 'boolean' ? raw.isGrounded : undefined,
    cached: typeof raw.cached === 'boolean' ? raw.cached : undefined,
  };
}

function sanitizeFiiDii(raw: unknown, fallback: FiiDiiSnapshot): FiiDiiSnapshot {
  if (!isPlainObject(raw)) return fallback;
  if (!isFiniteNum(raw.fiiNetCr) || !isFiniteNum(raw.diiNetCr)) return fallback;
  const dateLabel = typeof raw.dateLabel === 'string' && raw.dateLabel.trim() ? raw.dateLabel.trim() : fallback.dateLabel;
  const interpretation =
    typeof raw.interpretation === 'string' && raw.interpretation.trim()
      ? raw.interpretation.trim()
      : fallback.interpretation;
  return {
    dateLabel,
    fiiNetCr: Number(raw.fiiNetCr.toFixed(2)),
    diiNetCr: Number(raw.diiNetCr.toFixed(2)),
    interpretation,
    sources: sanitizeCitations(raw.sources),
    updatedAt: isFiniteNum(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : fallback.updatedAt,
    isLiveGrounded: typeof raw.isLiveGrounded === 'boolean' ? raw.isLiveGrounded : false,
    isGrounded: typeof raw.isGrounded === 'boolean' ? raw.isGrounded : undefined,
    cached: typeof raw.cached === 'boolean' ? raw.cached : undefined,
  };
}

function sanitizeMarketBrief(raw: unknown, fallback: MarketBriefSnapshot): MarketBriefSnapshot {
  if (!isPlainObject(raw)) return fallback;
  const headline = typeof raw.headline === 'string' && raw.headline.trim() ? raw.headline.trim() : '';
  const summary = typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim() : '';
  if (!headline || !summary) return fallback;
  return {
    headline,
    summary,
    niftyDriver: typeof raw.niftyDriver === 'string' ? raw.niftyDriver : fallback.niftyDriver,
    sectorFocus: typeof raw.sectorFocus === 'string' ? raw.sectorFocus : fallback.sectorFocus,
    globalRbiCues: typeof raw.globalRbiCues === 'string' ? raw.globalRbiCues : fallback.globalRbiCues,
    sources: sanitizeCitations(raw.sources),
    updatedAt: isFiniteNum(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : fallback.updatedAt,
    isLiveGrounded: typeof raw.isLiveGrounded === 'boolean' ? raw.isLiveGrounded : false,
    isGrounded: typeof raw.isGrounded === 'boolean' ? raw.isGrounded : undefined,
    cached: typeof raw.cached === 'boolean' ? raw.cached : undefined,
  };
}

function sanitizeChatMessage(raw: unknown): ChatMessage | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const role = raw.role === 'user' || raw.role === 'assistant' ? raw.role : null;
  const content = typeof raw.content === 'string' && raw.content.trim() ? raw.content : '';
  if (!id || !role || !content) return null;
  const mentionedSymbols = Array.isArray(raw.mentionedSymbols)
    ? raw.mentionedSymbols
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => Boolean(NSE_SEED_MAP[s]))
    : undefined;
  return {
    id,
    role,
    content,
    mentionedSymbols: mentionedSymbols && mentionedSymbols.length > 0 ? mentionedSymbols : undefined,
    sources: raw.sources ? sanitizeCitations(raw.sources) : undefined,
    modelUsed: typeof raw.modelUsed === 'string' ? raw.modelUsed : undefined,
    timestamp: isFiniteNum(raw.timestamp) && raw.timestamp > 0 ? raw.timestamp : Date.now(),
    isError: typeof raw.isError === 'boolean' ? raw.isError : undefined,
  };
}

function sanitizePersistedState(raw: unknown): PersistedState {
  const defaults = createDefaultPersistedState();
  if (!isPlainObject(raw)) return defaults;

  const theme: ThemeMode = raw.theme === 'dark' || raw.theme === 'light' ? raw.theme : defaults.theme;
  const profile = sanitizeProfile(raw.profile, defaults.profile);
  const startingCash =
    isFiniteNum(raw.startingCash) && raw.startingCash >= 5000 && raw.startingCash <= 100000000
      ? Number(raw.startingCash.toFixed(2))
      : defaults.startingCash;
  const paperCash =
    isFiniteNum(raw.paperCash) && raw.paperCash >= 0 && raw.paperCash <= 1000000000
      ? Number(raw.paperCash.toFixed(2))
      : defaults.paperCash;

  const positions = Array.isArray(raw.positions)
    ? raw.positions.map(sanitizePosition).filter((p): p is PaperPosition => p !== null)
    : defaults.positions;

  const closedTrades = Array.isArray(raw.closedTrades)
    ? raw.closedTrades.map(sanitizeClosedTrade).filter((t): t is ClosedTrade => t !== null)
    : defaults.closedTrades;

  const watchlist = Array.isArray(raw.watchlist)
    ? Array.from(
        new Set(
          raw.watchlist
            .filter((s): s is string => typeof s === 'string')
            .map((s) => normalizeSymbolAlias(s))
            .filter((s) => Boolean(NSE_SEED_MAP[s]))
        )
      )
    : defaults.watchlist;

  const alerts = Array.isArray(raw.alerts)
    ? raw.alerts.map(sanitizeAlert).filter((a): a is CustomAlert => a !== null)
    : defaults.alerts;

  const liveOverlays: Record<string, LiveGroundedStockOverlay> = {};
  if (isPlainObject(raw.liveOverlays)) {
    for (const [k, v] of Object.entries(raw.liveOverlays)) {
      const clean = sanitizeLiveOverlay(k, v);
      if (clean) liveOverlays[clean.symbol] = clean;
    }
  }

  const fiiDii = sanitizeFiiDii(raw.fiiDii, defaults.fiiDii);
  const marketBrief = sanitizeMarketBrief(raw.marketBrief, defaults.marketBrief);

  const sanitizedChat = Array.isArray(raw.chatMessages)
    ? raw.chatMessages.map(sanitizeChatMessage).filter((m): m is ChatMessage => m !== null).slice(-41)
    : [];
  const chatMessages = sanitizedChat.length > 0 ? sanitizedChat : defaults.chatMessages;

  const completedLessons = Array.isArray(raw.completedLessons)
    ? Array.from(
        new Set(
          raw.completedLessons.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
        )
      )
    : defaults.completedLessons;

  return {
    theme,
    profile,
    startingCash,
    paperCash,
    positions,
    closedTrades,
    watchlist,
    alerts,
    liveOverlays,
    fiiDii,
    marketBrief,
    chatMessages,
    completedLessons,
  };
}

function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultPersistedState();
    const parsed: unknown = JSON.parse(raw);
    return sanitizePersistedState(parsed);
  } catch {
    return createDefaultPersistedState();
  }
}

export interface PaperOrderDraft {
  symbol: string;
  qty?: number;
  entryPrice?: number;
  stopLoss?: number;
  target?: number;
  tradeType?: 'Delivery' | 'Intraday';
}

export interface IstMarketStatus {
  istTimeStr: string;
  label: string;
  isMarketOpen: boolean;
  session: 'PRE_OPEN' | 'LIVE' | 'CLOSED';
}

function getIstMarketStatus(): IstMarketStatus {
  const now = new Date();
  const rawTimeStr = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const istStr = rawTimeStr.replace(/^24:/, '00:');

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '10');
  const hour = rawHour === 24 ? 0 : Number.isFinite(rawHour) ? rawHour : 10;
  const rawMinute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const minute = Number.isFinite(rawMinute) ? rawMinute : 0;
  const totalMins = hour * 60 + minute;
  const isWeekday = weekday !== 'Sat' && weekday !== 'Sun';

  if (isWeekday && totalMins >= 540 && totalMins < 555) {
    return { istTimeStr: `${istStr} IST`, label: 'PRE-OPEN • 9:00–9:15 IST', isMarketOpen: false, session: 'PRE_OPEN' };
  }
  if (isWeekday && totalMins >= 555 && totalMins < 930) {
    return { istTimeStr: `${istStr} IST`, label: 'NSE LIVE • 9:15–3:30 IST', isMarketOpen: true, session: 'LIVE' };
  }
  return { istTimeStr: `${istStr} IST`, label: 'MARKET CLOSED • SIM MODE', isMarketOpen: false, session: 'CLOSED' };
}

interface AppContextValue {
  // Navigation
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  selectedSymbol: string;
  openAnalyzer: (symbol: string) => void;
  scannerSectorFilter: SectorName | 'ALL';
  setScannerSectorFilter: (sector: SectorName | 'ALL') => void;
  openScannerForSector: (sector: SectorName) => void;
  openAiGuruWithPrompt: (prompt: string) => void;
  pendingGuruPrompt: string | null;
  clearPendingGuruPrompt: () => void;

  // Modals
  showProfileModal: boolean;
  setShowProfileModal: (v: boolean) => void;
  showSettingsModal: boolean;
  setShowSettingsModal: (v: boolean) => void;
  paperOrderDraft: PaperOrderDraft | null;
  openPaperOrderModal: (draft: PaperOrderDraft) => void;
  closePaperOrderModal: () => void;
  alertModalSymbol: string | null;
  setAlertModalSymbol: (sym: string | null) => void;

  // Market Data & Live Ticks
  stocks: ComputedStock[];
  stockMap: Record<string, ComputedStock>;
  benchmarks: BenchmarkIndex[];
  isTickRunning: boolean;
  toggleTicks: () => void;
  istStatus: IstMarketStatus;

  // Grounded AI snapshots
  fiiDii: FiiDiiSnapshot;
  setFiiDii: (snap: FiiDiiSnapshot) => void;
  marketBrief: MarketBriefSnapshot;
  setMarketBrief: (snap: MarketBriefSnapshot) => void;
  setStockLiveOverlay: (overlay: LiveGroundedStockOverlay) => void;

  // User Profile & Theme
  theme: ThemeMode;
  toggleTheme: () => void;
  profile: UserProfile;
  updateProfile: (p: UserProfile) => void;

  // Paper Portfolio
  paperCash: number;
  startingCash: number;
  setCustomVirtualCash: (newCash: number) => void;
  positions: PaperPosition[];
  closedTrades: ClosedTrade[];
  placePaperTrade: (order: {
    symbol: string;
    tradeType: 'Delivery' | 'Intraday';
    qty: number;
    entryPrice: number;
    stopLoss: number;
    target: number;
    autoTrigger: boolean;
  }) => { ok: boolean; error?: string };
  squareOffPosition: (positionId: string, note?: string, reason?: ClosedTrade['exitReason'], exitPriceOverride?: number) => void;
  togglePositionAutoTrigger: (positionId: string) => void;

  // Watchlist & Alerts
  watchlist: string[];
  toggleWatchlist: (symbol: string) => void;
  alerts: CustomAlert[];
  addAlert: (symbol: string, type: CustomAlert['type'], threshold: number) => void;
  deleteAlert: (id: string) => void;

  // Chat & Academy
  chatMessages: ChatMessage[];
  appendChatMessage: (msg: ChatMessage) => void;
  clearChat: () => void;
  completedLessons: string[];
  markLessonComplete: (lessonId: string) => void;

  // Export / Import / Reset & Toasts
  exportDataJson: () => string;
  importDataJson: (raw: string) => { ok: boolean; error?: string };
  resetDemoData: () => void;
  toasts: ToastItem[];
  pushToast: (title: string, message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [persisted, setPersisted] = useState<PersistedState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('pulse');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('RELIANCE');
  const [scannerSectorFilter, setScannerSectorFilter] = useState<SectorName | 'ALL'>('ALL');
  const [pendingGuruPrompt, setPendingGuruPrompt] = useState<string | null>(null);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [paperOrderDraft, setPaperOrderDraft] = useState<PaperOrderDraft | null>(null);
  const [alertModalSymbol, setAlertModalSymbol] = useState<string | null>(null);

  const [isTickRunning, setIsTickRunning] = useState(true);
  const [istStatus, setIstStatus] = useState<IstMarketStatus>(() => getIstMarketStatus());
  const [benchmarks, setBenchmarks] = useState<BenchmarkIndex[]>(INITIAL_BENCHMARKS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Live prices map initialized from persisted grounded livePrice (if available) or NSE_UNIVERSE basePrice
  const [livePrices, setLivePrices] = useState<Record<string, { price: number; high: number; low: number }>>(() => {
    const map: Record<string, { price: number; high: number; low: number }> = {};
    for (const s of NSE_UNIVERSE) {
      const overlayPrice = persisted.liveOverlays[s.symbol]?.livePrice;
      const startPrice =
        typeof overlayPrice === 'number' && Number.isFinite(overlayPrice) && overlayPrice > 0
          ? Number(overlayPrice.toFixed(2))
          : s.basePrice;
      map[s.symbol] = {
        price: startPrice,
        high: Number((Math.max(startPrice, s.prevClose) * 1.0085).toFixed(2)),
        low: Number((Math.min(startPrice, s.prevClose) * 0.9915).toFixed(2)),
      };
    }
    return map;
  });

  // Refs synced with latest state for race-free callbacks, ticks, and unmount cleanup
  const paperCashRef = useRef<number>(persisted.paperCash);
  paperCashRef.current = persisted.paperCash;

  const liveOverlaysRef = useRef<Record<string, LiveGroundedStockOverlay>>(persisted.liveOverlays);
  liveOverlaysRef.current = persisted.liveOverlays;

  const closingIdsRef = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Pre-compute baseline 240-bar 1D candles once per stock so EMA 200 is genuinely computed
  const baseCandlesRef = useRef<Record<string, ReturnType<typeof generateOHLCVCandles>>>({});
  if (Object.keys(baseCandlesRef.current).length === 0) {
    for (const s of NSE_UNIVERSE) {
      const overlayPrice = persisted.liveOverlays[s.symbol]?.livePrice;
      const anchorPrice =
        typeof overlayPrice === 'number' && Number.isFinite(overlayPrice) && overlayPrice > 0
          ? Number(overlayPrice.toFixed(2))
          : s.basePrice;
      baseCandlesRef.current[s.symbol] = generateOHLCVCandles(s, '1D', anchorPrice, 240);
    }
  }

  // Clear all pending toast timeouts on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((handle) => clearTimeout(handle));
      timers.clear();
    };
  }, []);

  const pushToast = useCallback((title: string, message: string, tone: ToastItem['tone'] = 'indigo') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, tone }]);
    const handle = setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
    toastTimersRef.current.set(id, handle);
  }, []);

  const dismissToast = useCallback((id: string) => {
    const handle = toastTimersRef.current.get(id);
    if (handle) {
      clearTimeout(handle);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync dark/light mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (persisted.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', persisted.theme === 'dark' ? '#090D16' : '#F8FAFC');
    }
  }, [persisted.theme]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore quota exceeded
    }
  }, [persisted]);

  // Prune closingIdsRef whenever open positions change
  useEffect(() => {
    const openIds = new Set(persisted.positions.map((p) => p.id));
    closingIdsRef.current.forEach((id) => {
      if (!openIds.has(id)) {
        closingIdsRef.current.delete(id);
      }
    });
  }, [persisted.positions]);

  // IST Clock checked every 15s (and on tab focus), updating state only when minute or session changes
  useEffect(() => {
    const syncIstStatus = () => {
      const next = getIstMarketStatus();
      setIstStatus((prev) =>
        prev.istTimeStr === next.istTimeStr &&
        prev.session === next.session &&
        prev.label === next.label &&
        prev.isMarketOpen === next.isMarketOpen
          ? prev
          : next
      );
    };
    const timer = setInterval(syncIstStatus, 15000);
    const onVisibility = () => {
      if (!document.hidden) syncIstStatus();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Compute full 30-stock quant dataset whenever prices, profile, or grounded overlays update
  const stocks = useMemo<ComputedStock[]>(() => {
    return NSE_UNIVERSE.map((seed) => {
      const live = livePrices[seed.symbol] ?? {
        price: seed.basePrice,
        high: seed.basePrice * 1.008,
        low: seed.basePrice * 0.992,
      };
      const baseCandles = baseCandlesRef.current[seed.symbol];
      const updatedCandles = baseCandles.slice();
      const last = updatedCandles[updatedCandles.length - 1];
      updatedCandles[updatedCandles.length - 1] = {
        ...last,
        close: live.price,
        high: Math.max(last.high, live.high, live.price),
        low: Math.min(last.low, live.low, live.price),
      };

      const change = Number((live.price - seed.prevClose).toFixed(2));
      const changePct = Number(((change / seed.prevClose) * 100).toFixed(2));
      const indicators = computeAllIndicators(updatedCandles);
      const liveOverlay = persisted.liveOverlays[seed.symbol];
      const analysis = computeConfluenceAnalysis(
        seed,
        live.price,
        changePct,
        indicators,
        persisted.profile,
        liveOverlay
      );

      return {
        seed,
        price: live.price,
        change,
        changePct,
        dayHigh: Math.max(live.high, live.price),
        dayLow: Math.min(live.low, live.price),
        candles1D: updatedCandles,
        indicators,
        analysis,
        liveOverlay,
      };
    });
  }, [livePrices, persisted.profile, persisted.liveOverlays]);

  const stockMap = useMemo(() => {
    const m: Record<string, ComputedStock> = {};
    for (const s of stocks) m[s.seed.symbol] = s;
    return m;
  }, [stocks]);

  // Live Market Tick Engine (every 2.5 seconds; pauses automatically when tab is hidden)
  useEffect(() => {
    if (!isTickRunning) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;

      setLivePrices((prev) => {
        const next: typeof prev = { ...prev };
        for (const seed of NSE_UNIVERSE) {
          const cur = prev[seed.symbol];
          if (!cur) continue;
          const overlayPrice = liveOverlaysRef.current[seed.symbol]?.livePrice;
          const anchorPrice =
            typeof overlayPrice === 'number' && Number.isFinite(overlayPrice) && overlayPrice > 0
              ? overlayPrice
              : seed.basePrice;
          // Slight mean-reverting realistic intraday micro-tick (+/- 0.28%) anchored to livePrice when available
          const driftPull = ((anchorPrice - cur.price) / anchorPrice) * 0.04;
          const randStep = (Math.random() - 0.496) * 0.0046;
          const rawNext = cur.price * (1 + randStep + driftPull);
          // Tick in ₹0.05 NSE tick increments
          const ticked = Math.max(10, Math.round(rawNext * 20) / 20);
          next[seed.symbol] = {
            price: Number(ticked.toFixed(2)),
            high: Math.max(cur.high, ticked),
            low: Math.min(cur.low, ticked),
          };
        }
        return next;
      });

      setBenchmarks((prev) =>
        prev.map((b) => {
          const step = (Math.random() - 0.495) * (b.isVolatility ? 0.008 : 0.0014);
          const nextVal = Number(Math.max(1, b.value * (1 + step)).toFixed(2));
          const change = Number((nextVal - b.prevClose).toFixed(2));
          const changePct = Number(((change / b.prevClose) * 100).toFixed(2));
          return { ...b, value: nextVal, change, changePct };
        })
      );
    }, 2500);

    return () => clearInterval(interval);
  }, [isTickRunning]);

  // Evaluate Price & Score Alerts + Auto SL / Target execution on ticks
  const stockMapRef = useRef(stockMap);
  stockMapRef.current = stockMap;

  const squareOffPosition = useCallback(
    (
      positionId: string,
      note = 'Closed manually from Paper Portfolio.',
      reason: ClosedTrade['exitReason'] = 'Manual Square Off',
      exitPriceOverride?: number
    ) => {
      setPersisted((prev) => {
        const pos = prev.positions.find((p) => p.id === positionId);
        if (!pos) return prev;
        const currentStock = stockMapRef.current[pos.symbol];
        const rawExit = exitPriceOverride ?? currentStock?.price ?? pos.entryPrice;
        const exitPrice = Number.isFinite(rawExit) && rawExit > 0 ? Number(rawExit.toFixed(2)) : pos.entryPrice;
        const chargesInfo = calculateIndianTradeCharges({
          qty: pos.qty,
          buyPrice: pos.entryPrice,
          sellPrice: exitPrice,
          tradeType: pos.tradeType,
        });
        const netProceeds = pos.qty * exitPrice - chargesInfo.totalCharges;
        const invested = pos.qty * pos.entryPrice;
        const pnlPct = invested > 0 ? Number(((chargesInfo.netProfitAfterTax / invested) * 100).toFixed(2)) : 0;

        const closed: ClosedTrade = {
          id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          symbol: pos.symbol,
          name: pos.name,
          tradeType: pos.tradeType,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice,
          grossPnl: chargesInfo.grossProfit,
          charges: chargesInfo.totalCharges,
          netPnl: chargesInfo.netProfitAfterTax,
          pnlPct,
          exitReason: reason,
          openedAt: pos.openedAt,
          closedAt: Date.now(),
          note,
        };

        return {
          ...prev,
          paperCash: Number(Math.max(0, prev.paperCash + netProceeds).toFixed(2)),
          positions: prev.positions.filter((p) => p.id !== positionId),
          closedTrades: [closed, ...prev.closedTrades],
        };
      });
    },
    []
  );

  useEffect(() => {
    // Check alerts
    const triggeredAlerts: { id: string; msg: string; sym: string }[] = [];
    for (const al of persisted.alerts) {
      if (!al.active || al.triggered) continue;
      const st = stockMap[al.symbol];
      if (!st) continue;
      if (al.type === 'PRICE_ABOVE' && st.price >= al.threshold) {
        triggeredAlerts.push({ id: al.id, sym: al.symbol, msg: `${al.symbol} crossed above ${formatINR(al.threshold)} (Now ${formatINR(st.price)})` });
      } else if (al.type === 'PRICE_BELOW' && st.price <= al.threshold) {
        triggeredAlerts.push({ id: al.id, sym: al.symbol, msg: `${al.symbol} dropped below ${formatINR(al.threshold)} (Now ${formatINR(st.price)})` });
      } else if (al.type === 'SCORE_ABOVE' && st.analysis.score >= al.threshold) {
        triggeredAlerts.push({ id: al.id, sym: al.symbol, msg: `${al.symbol} AI Confluence Score reached ${st.analysis.score}/100 (>= ${al.threshold})` });
      }
    }

    if (triggeredAlerts.length > 0) {
      setPersisted((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) =>
          triggeredAlerts.some((t) => t.id === a.id) ? { ...a, triggered: true, triggeredAt: Date.now() } : a
        ),
      }));
      triggeredAlerts.forEach((t) => pushToast(`Alert Triggered · ${t.sym}`, t.msg, 'amber'));
    }

    // Check Auto SL / Target execution on open paper positions (deduped via closingIdsRef)
    for (const pos of persisted.positions) {
      if (!pos.autoTrigger) continue;
      if (closingIdsRef.current.has(pos.id)) continue;
      const st = stockMap[pos.symbol];
      if (!st) continue;
      if (pos.stopLoss > 0 && st.price <= pos.stopLoss) {
        closingIdsRef.current.add(pos.id);
        squareOffPosition(
          pos.id,
          `Auto Stop-Loss executed at ${formatINR(st.price)} protecting capital.`,
          'Stop-Loss Hit (Auto)',
          st.price
        );
        pushToast(`Stop-Loss Executed · ${pos.symbol}`, `Auto-exited ${pos.qty} qty at ${formatINR(st.price)}`, 'coral');
      } else if (pos.target > 0 && st.price >= pos.target) {
        closingIdsRef.current.add(pos.id);
        squareOffPosition(
          pos.id,
          `Auto Target achieved at ${formatINR(st.price)}!`,
          'Target Hit (Auto)',
          st.price
        );
        pushToast(`Target Hit · ${pos.symbol}`, `Auto-booked profit on ${pos.qty} qty at ${formatINR(st.price)}`, 'emerald');
      }
    }
  }, [stockMap, persisted.alerts, persisted.positions, pushToast, squareOffPosition]);

  // Actions
  const openAnalyzer = useCallback(
    (symbol: string) => {
      const normalized = normalizeSymbolAlias(symbol);
      if (!stockMapRef.current[normalized]) {
        pushToast('Symbol Unavailable', `${normalized || 'Stock'} is not in the active NSE universe.`, 'amber');
        return;
      }
      setSelectedSymbol(normalized);
      setActiveTab('analyze');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushToast]
  );

  const openScannerForSector = useCallback((sector: SectorName) => {
    setScannerSectorFilter(sector);
    setActiveTab('scanner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openAiGuruWithPrompt = useCallback((prompt: string) => {
    setPendingGuruPrompt(prompt);
    setActiveTab('guru');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearPendingGuruPrompt = useCallback(() => setPendingGuruPrompt(null), []);

  const openPaperOrderModal = useCallback((draft: PaperOrderDraft) => setPaperOrderDraft(draft), []);
  const closePaperOrderModal = useCallback(() => setPaperOrderDraft(null), []);

  const toggleTicks = useCallback(() => setIsTickRunning((v) => !v), []);

  const toggleTheme = useCallback(() => {
    setPersisted((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  }, []);

  const updateProfile = useCallback(
    (p: UserProfile) => {
      const clean = sanitizeProfile(p, DEFAULT_PROFILE);
      setPersisted((prev) => ({ ...prev, profile: clean }));
      pushToast('Profile Updated', `Capital ${formatINR(clean.capital, 0)} · ${clean.style} · ${clean.riskPct}% Risk (${clean.language})`, 'indigo');
    },
    [pushToast]
  );

  const setFiiDii = useCallback((snap: FiiDiiSnapshot) => {
    setPersisted((prev) => ({ ...prev, fiiDii: snap }));
  }, []);

  const setMarketBrief = useCallback((snap: MarketBriefSnapshot) => {
    setPersisted((prev) => ({ ...prev, marketBrief: snap }));
  }, []);

  const setStockLiveOverlay = useCallback((overlay: LiveGroundedStockOverlay) => {
    const symbol = overlay.symbol.trim().toUpperCase();
    const seed = NSE_SEED_MAP[symbol];
    const normalizedOverlay: LiveGroundedStockOverlay = { ...overlay, symbol };

    if (
      seed &&
      typeof normalizedOverlay.livePrice === 'number' &&
      Number.isFinite(normalizedOverlay.livePrice) &&
      normalizedOverlay.livePrice > 0
    ) {
      const anchoredPrice = Number(normalizedOverlay.livePrice.toFixed(2));
      baseCandlesRef.current[symbol] = generateOHLCVCandles(seed, '1D', anchoredPrice, 240);
      setLivePrices((prev) => {
        const cur = prev[symbol];
        const withinRange = cur && Math.abs(cur.price - anchoredPrice) / anchoredPrice < 0.05;
        return {
          ...prev,
          [symbol]: {
            price: anchoredPrice,
            high: withinRange
              ? Number(Math.max(cur.high, anchoredPrice).toFixed(2))
              : Number((anchoredPrice * 1.006).toFixed(2)),
            low: withinRange
              ? Number(Math.min(cur.low, anchoredPrice).toFixed(2))
              : Number((anchoredPrice * 0.994).toFixed(2)),
          },
        };
      });
    }

    setPersisted((prev) => ({
      ...prev,
      liveOverlays: { ...prev.liveOverlays, [symbol]: normalizedOverlay },
    }));
  }, []);

  const setCustomVirtualCash = useCallback(
    (newCash: number) => {
      if (!Number.isFinite(newCash)) return;
      const clamped = Math.max(5000, Math.min(10000000, Math.round(newCash)));
      paperCashRef.current = clamped;
      setPersisted((prev) => ({
        ...prev,
        startingCash: clamped,
        paperCash: clamped,
        positions: [],
        closedTrades: [],
      }));
      pushToast('Paper Portfolio Reset', `Virtual cash set to ${formatINR(clamped, 0)}.`, 'indigo');
    },
    [pushToast]
  );

  const placePaperTrade = useCallback(
    (order: {
      symbol: string;
      tradeType: 'Delivery' | 'Intraday';
      qty: number;
      entryPrice: number;
      stopLoss: number;
      target: number;
      autoTrigger: boolean;
    }): { ok: boolean; error?: string } => {
      const sym = order.symbol.trim().toUpperCase();
      const st = stockMapRef.current[sym];
      if (!st) return { ok: false, error: 'Invalid NSE stock symbol.' };

      if (!Number.isFinite(order.qty)) {
        return { ok: false, error: 'Quantity must be a valid number.' };
      }
      const qty = Math.floor(order.qty);
      if (qty <= 0) return { ok: false, error: 'Quantity must be at least 1 share.' };

      if (!Number.isFinite(order.entryPrice) || order.entryPrice <= 0) {
        return { ok: false, error: 'Entry Price must be a valid positive number.' };
      }
      if (!Number.isFinite(order.stopLoss) || order.stopLoss < 0) {
        return { ok: false, error: 'Stop-Loss must be a valid non-negative number.' };
      }
      if (!Number.isFinite(order.target) || order.target < 0) {
        return { ok: false, error: 'Target must be a valid non-negative number.' };
      }

      const entryPrice = Number(order.entryPrice.toFixed(2));
      const stopLoss = Number(order.stopLoss.toFixed(2));
      const target = Number(order.target.toFixed(2));

      if (stopLoss > 0 && stopLoss >= entryPrice) {
        return { ok: false, error: 'Stop-Loss must be lower than Entry Price for a Buy trade.' };
      }
      if (target > 0 && target <= entryPrice) {
        return { ok: false, error: 'Target must be higher than Entry Price for a Buy trade.' };
      }

      const cost = Number((qty * entryPrice).toFixed(2));
      if (cost > paperCashRef.current) {
        return {
          ok: false,
          error: `Insufficient virtual cash. Required ${formatINR(cost)}, available ${formatINR(paperCashRef.current)}.`,
        };
      }

      // Reserve synchronously against rapid double-clicks
      paperCashRef.current = Number((paperCashRef.current - cost).toFixed(2));

      const newPos: PaperPosition = {
        id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: st.seed.symbol,
        name: st.seed.name,
        tradeType: order.tradeType,
        qty,
        entryPrice,
        stopLoss,
        target,
        autoTrigger: order.autoTrigger,
        openedAt: Date.now(),
        setupScore: st.analysis.score,
      };

      setPersisted((prev) => {
        if (cost > prev.paperCash) {
          paperCashRef.current = prev.paperCash;
          return prev;
        }
        return {
          ...prev,
          paperCash: Number((prev.paperCash - cost).toFixed(2)),
          positions: [newPos, ...prev.positions],
        };
      });

      pushToast(
        `Paper Buy Executed · ${sym}`,
        `Bought ${qty} shares @ ${formatINR(entryPrice)} (${order.tradeType})`,
        'emerald'
      );
      return { ok: true };
    },
    [pushToast]
  );

  const togglePositionAutoTrigger = useCallback((positionId: string) => {
    setPersisted((prev) => ({
      ...prev,
      positions: prev.positions.map((p) => (p.id === positionId ? { ...p, autoTrigger: !p.autoTrigger } : p)),
    }));
  }, []);

  const toggleWatchlist = useCallback((symbol: string) => {
    const sym = symbol.trim().toUpperCase();
    if (!NSE_SEED_MAP[sym]) return;
    setPersisted((prev) => {
      const exists = prev.watchlist.includes(sym);
      const next = exists ? prev.watchlist.filter((s) => s !== sym) : [sym, ...prev.watchlist];
      return { ...prev, watchlist: next };
    });
  }, []);

  const addAlert = useCallback(
    (symbol: string, type: CustomAlert['type'], threshold: number) => {
      const sym = symbol.trim().toUpperCase();
      if (!stockMapRef.current[sym]) {
        pushToast('Invalid Alert', 'Please select a valid NSE stock symbol.', 'coral');
        return;
      }
      if (!VALID_ALERT_TYPES.has(type)) {
        pushToast('Invalid Alert', 'Unsupported alert condition type.', 'coral');
        return;
      }
      if (!Number.isFinite(threshold) || threshold <= 0) {
        pushToast('Invalid Threshold', 'Alert threshold must be a positive number.', 'coral');
        return;
      }
      if (type === 'SCORE_ABOVE' && (threshold < 1 || threshold > 100)) {
        pushToast('Invalid Score Threshold', 'Confluence score threshold must be between 1 and 100.', 'coral');
        return;
      }

      const cleanThreshold = type === 'SCORE_ABOVE' ? Math.round(threshold) : Number(threshold.toFixed(2));
      const alert: CustomAlert = {
        id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        symbol: sym,
        type,
        threshold: cleanThreshold,
        active: true,
        triggered: false,
        createdAt: Date.now(),
      };
      setPersisted((prev) => ({ ...prev, alerts: [alert, ...prev.alerts] }));
      pushToast('Alert Created', `Watching ${sym} (${type.replace('_', ' ')} ${cleanThreshold})`, 'indigo');
    },
    [pushToast]
  );

  const deleteAlert = useCallback((id: string) => {
    setPersisted((prev) => ({ ...prev, alerts: prev.alerts.filter((a) => a.id !== id) }));
  }, []);

  const appendChatMessage = useCallback((msg: ChatMessage) => {
    setPersisted((prev) => ({ ...prev, chatMessages: [...prev.chatMessages.slice(-40), msg] }));
  }, []);

  const clearChat = useCallback(() => {
    setPersisted((prev) => ({ ...prev, chatMessages: createDefaultChat() }));
  }, []);

  const markLessonComplete = useCallback((lessonId: string) => {
    setPersisted((prev) =>
      prev.completedLessons.includes(lessonId)
        ? prev
        : { ...prev, completedLessons: [...prev.completedLessons, lessonId] }
    );
  }, []);

  const exportDataJson = useCallback(() => {
    return JSON.stringify({ app: 'BharatQuant AI', version: 1, exportedAt: new Date().toISOString(), data: persisted }, null, 2);
  }, [persisted]);

  const importDataJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed: unknown = JSON.parse(raw);
        const payload = isPlainObject(parsed) && 'data' in parsed ? parsed.data : parsed;
        if (
          !isPlainObject(payload) ||
          !isFiniteNum(payload.paperCash) ||
          payload.paperCash < 0 ||
          !Array.isArray(payload.watchlist)
        ) {
          return { ok: false, error: 'Invalid BharatQuant backup JSON structure.' };
        }
        const sanitized = sanitizePersistedState(payload);
        paperCashRef.current = sanitized.paperCash;
        setPersisted(sanitized);

        // Re-sync livePrices & baseline 240-bar candles for any restored grounded overlays
        const overlayEntries = Object.values(sanitized.liveOverlays).filter(
          (o): o is LiveGroundedStockOverlay & { livePrice: number } =>
            typeof o.livePrice === 'number' && Number.isFinite(o.livePrice) && o.livePrice > 0
        );
        if (overlayEntries.length > 0) {
          setLivePrices((prev) => {
            const next = { ...prev };
            for (const o of overlayEntries) {
              const seed = NSE_SEED_MAP[o.symbol];
              if (!seed) continue;
              const anchored = Number(o.livePrice.toFixed(2));
              baseCandlesRef.current[o.symbol] = generateOHLCVCandles(seed, '1D', anchored, 240);
              next[o.symbol] = {
                price: anchored,
                high: Number((anchored * 1.006).toFixed(2)),
                low: Number((anchored * 0.994).toFixed(2)),
              };
            }
            return next;
          });
        }

        pushToast('Backup Imported', 'Your Paper Portfolio, Watchlist, Alerts & Profile were restored.', 'emerald');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not parse JSON file.' };
      }
    },
    [pushToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createDefaultPersistedState();
    paperCashRef.current = fresh.paperCash;
    setPersisted(fresh);
    pushToast('Demo Data Restored', 'Reset to ₹1,00,000 Paper Portfolio & default NSE Watchlist.', 'amber');
  }, [pushToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      selectedSymbol,
      openAnalyzer,
      scannerSectorFilter,
      setScannerSectorFilter,
      openScannerForSector,
      openAiGuruWithPrompt,
      pendingGuruPrompt,
      clearPendingGuruPrompt,
      showProfileModal,
      setShowProfileModal,
      showSettingsModal,
      setShowSettingsModal,
      paperOrderDraft,
      openPaperOrderModal,
      closePaperOrderModal,
      alertModalSymbol,
      setAlertModalSymbol,
      stocks,
      stockMap,
      benchmarks,
      isTickRunning,
      toggleTicks,
      istStatus,
      fiiDii: persisted.fiiDii,
      setFiiDii,
      marketBrief: persisted.marketBrief,
      setMarketBrief,
      setStockLiveOverlay,
      theme: persisted.theme,
      toggleTheme,
      profile: persisted.profile,
      updateProfile,
      paperCash: persisted.paperCash,
      startingCash: persisted.startingCash,
      setCustomVirtualCash,
      positions: persisted.positions,
      closedTrades: persisted.closedTrades,
      placePaperTrade,
      squareOffPosition,
      togglePositionAutoTrigger,
      watchlist: persisted.watchlist,
      toggleWatchlist,
      alerts: persisted.alerts,
      addAlert,
      deleteAlert,
      chatMessages: persisted.chatMessages,
      appendChatMessage,
      clearChat,
      completedLessons: persisted.completedLessons,
      markLessonComplete,
      exportDataJson,
      importDataJson,
      resetDemoData,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      activeTab,
      selectedSymbol,
      openAnalyzer,
      scannerSectorFilter,
      openScannerForSector,
      openAiGuruWithPrompt,
      pendingGuruPrompt,
      clearPendingGuruPrompt,
      showProfileModal,
      showSettingsModal,
      paperOrderDraft,
      openPaperOrderModal,
      closePaperOrderModal,
      alertModalSymbol,
      stocks,
      stockMap,
      benchmarks,
      isTickRunning,
      toggleTicks,
      istStatus,
      persisted.fiiDii,
      setFiiDii,
      persisted.marketBrief,
      setMarketBrief,
      setStockLiveOverlay,
      persisted.theme,
      toggleTheme,
      persisted.profile,
      updateProfile,
      persisted.paperCash,
      persisted.startingCash,
      setCustomVirtualCash,
      persisted.positions,
      persisted.closedTrades,
      placePaperTrade,
      squareOffPosition,
      togglePositionAutoTrigger,
      persisted.watchlist,
      toggleWatchlist,
      persisted.alerts,
      addAlert,
      deleteAlert,
      persisted.chatMessages,
      appendChatMessage,
      clearChat,
      persisted.completedLessons,
      markLessonComplete,
      exportDataJson,
      importDataJson,
      resetDemoData,
      toasts,
      pushToast,
      dismissToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
