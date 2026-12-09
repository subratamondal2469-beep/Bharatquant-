import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_BENCHMARKS,
  INITIAL_FII_DII,
  INITIAL_MARKET_BRIEF,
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
  ClosedTrade,
  ComputedStock,
  CustomAlert,
  FiiDiiSnapshot,
  LiveGroundedStockOverlay,
  MarketBriefSnapshot,
  PaperPosition,
  SectorName,
  ThemeMode,
  ToastItem,
  UserProfile,
  WorkspaceTab,
} from '../types';

const STORAGE_KEY = 'bharatquant_ai_state_v1';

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

const DEFAULT_WATCHLIST = ['RELIANCE', 'HAL', 'ICICIBANK', 'BEL', 'TCS', 'TATAMOTORS'];

const DEFAULT_POSITIONS: PaperPosition[] = [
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
    openedAt: Date.now() - 1000 * 60 * 60 * 48,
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
    openedAt: Date.now() - 1000 * 60 * 60 * 24,
    setupScore: 84,
  },
];

const DEFAULT_CLOSED_TRADES: ClosedTrade[] = [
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
    openedAt: Date.now() - 1000 * 60 * 60 * 140,
    closedAt: Date.now() - 1000 * 60 * 60 * 36,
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
    openedAt: Date.now() - 1000 * 60 * 60 * 96,
    closedAt: Date.now() - 1000 * 60 * 60 * 92,
    note: 'Honored strict Stop-Loss quickly; avoided averaging down into intraday chop.',
  },
];

const DEFAULT_ALERTS: CustomAlert[] = [
  {
    id: 'al-demo-1',
    symbol: 'SBIN',
    type: 'PRICE_ABOVE',
    threshold: 865,
    active: true,
    triggered: false,
    createdAt: Date.now() - 1000 * 60 * 60 * 12,
  },
  {
    id: 'al-demo-2',
    symbol: 'RELIANCE',
    type: 'SCORE_ABOVE',
    threshold: 80,
    active: true,
    triggered: false,
    createdAt: Date.now() - 1000 * 60 * 60 * 6,
  },
];

const DEFAULT_CHAT: ChatMessage[] = [
  {
    id: 'welcome-guru',
    role: 'assistant',
    content:
      'Namaste! I am **BharatQuant AI Guru** — your free Indian Stock Market (NSE/BSE) research & trade copilot.\n\nI can scan our 30-stock NSE confluence universe for your exact ₹ capital & risk profile, fetch **live Google Search market news** with citations, audit your Paper Portfolio, or explain technicals in simple Hinglish.\n\nPick a starter prompt below or ask me anything about Dalal Street!',
    mentionedSymbols: ['HAL', 'ICICIBANK', 'RELIANCE'],
    timestamp: Date.now(),
  },
];

function createDefaultPersistedState(): PersistedState {
  const investedDemo = DEFAULT_POSITIONS.reduce((s, p) => s + p.qty * p.entryPrice, 0);
  const realizedDemo = DEFAULT_CLOSED_TRADES.reduce((s, t) => s + t.netPnl, 0);
  return {
    theme: 'dark',
    profile: DEFAULT_PROFILE,
    startingCash: 100000,
    paperCash: Number((100000 - investedDemo + realizedDemo).toFixed(2)),
    positions: DEFAULT_POSITIONS,
    closedTrades: DEFAULT_CLOSED_TRADES,
    watchlist: DEFAULT_WATCHLIST,
    alerts: DEFAULT_ALERTS,
    liveOverlays: {},
    fiiDii: INITIAL_FII_DII,
    marketBrief: INITIAL_MARKET_BRIEF,
    chatMessages: DEFAULT_CHAT,
    completedLessons: [],
  };
}

function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultPersistedState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const defaults = createDefaultPersistedState();
    return {
      ...defaults,
      ...parsed,
      profile: { ...defaults.profile, ...(parsed.profile ?? {}) },
      fiiDii: parsed.fiiDii ?? defaults.fiiDii,
      marketBrief: parsed.marketBrief ?? defaults.marketBrief,
      chatMessages: Array.isArray(parsed.chatMessages) && parsed.chatMessages.length > 0 ? parsed.chatMessages : defaults.chatMessages,
    };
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
  const istStr = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '10');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const totalMins = hour * 60 + minute;
  const isWeekday = weekday !== 'Sat' && weekday !== 'Sun';

  if (isWeekday && totalMins >= 540 && totalMins < 555) {
    return { istTimeStr: `${istStr} IST`, label: 'PRE-OPEN • 9:00–9:15 IST', isMarketOpen: false, session: 'PRE_OPEN' };
  }
  if (isWeekday && totalMins >= 555 && totalMins <= 930) {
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

  // Live prices map initialized from NSE_UNIVERSE basePrice
  const [livePrices, setLivePrices] = useState<Record<string, { price: number; high: number; low: number }>>(() => {
    const map: Record<string, { price: number; high: number; low: number }> = {};
    for (const s of NSE_UNIVERSE) {
      map[s.symbol] = {
        price: s.basePrice,
        high: Number((Math.max(s.basePrice, s.prevClose) * 1.0085).toFixed(2)),
        low: Number((Math.min(s.basePrice, s.prevClose) * 0.9915).toFixed(2)),
      };
    }
    return map;
  });

  // Pre-compute baseline 1D candles once per stock (final candle updates dynamically with live price)
  const baseCandlesRef = useRef<Record<string, ReturnType<typeof generateOHLCVCandles>>>({});
  if (Object.keys(baseCandlesRef.current).length === 0) {
    for (const s of NSE_UNIVERSE) {
      baseCandlesRef.current[s.symbol] = generateOHLCVCandles(s, '1D', s.basePrice, 130);
    }
  }

  const pushToast = useCallback((title: string, message: string, tone: ToastItem['tone'] = 'indigo') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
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

  // IST Clock every 1s
  useEffect(() => {
    const timer = setInterval(() => setIstStatus(getIstMarketStatus()), 1000);
    return () => clearInterval(timer);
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

  // Live Market Tick Engine (every 2.5 seconds)
  useEffect(() => {
    if (!isTickRunning) return;
    const interval = setInterval(() => {
      setLivePrices((prev) => {
        const next: typeof prev = { ...prev };
        for (const seed of NSE_UNIVERSE) {
          const cur = prev[seed.symbol];
          if (!cur) continue;
          // Slight mean-reverting realistic intraday micro-tick (+/- 0.28%)
          const driftPull = (seed.basePrice - cur.price) / seed.basePrice * 0.04;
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
        const exitPrice = exitPriceOverride ?? currentStock?.price ?? pos.entryPrice;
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
          paperCash: Number((prev.paperCash + netProceeds).toFixed(2)),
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

    // Check Auto SL / Target execution on open paper positions
    for (const pos of persisted.positions) {
      if (!pos.autoTrigger) continue;
      const st = stockMap[pos.symbol];
      if (!st) continue;
      if (pos.stopLoss > 0 && st.price <= pos.stopLoss) {
        squareOffPosition(
          pos.id,
          `Auto Stop-Loss executed at ${formatINR(st.price)} protecting capital.`,
          'Stop-Loss Hit (Auto)',
          st.price
        );
        pushToast(`Stop-Loss Executed · ${pos.symbol}`, `Auto-exited ${pos.qty} qty at ${formatINR(st.price)}`, 'coral');
      } else if (pos.target > 0 && st.price >= pos.target) {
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
  const openAnalyzer = useCallback((symbol: string) => {
    setSelectedSymbol(symbol);
    setActiveTab('analyze');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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

  const updateProfile = useCallback((p: UserProfile) => {
    setPersisted((prev) => ({ ...prev, profile: p }));
    pushToast('Profile Updated', `Capital ${formatINR(p.capital, 0)} · ${p.style} · ${p.riskPct}% Risk (${p.language})`, 'indigo');
  }, [pushToast]);

  const setFiiDii = useCallback((snap: FiiDiiSnapshot) => {
    setPersisted((prev) => ({ ...prev, fiiDii: snap }));
  }, []);

  const setMarketBrief = useCallback((snap: MarketBriefSnapshot) => {
    setPersisted((prev) => ({ ...prev, marketBrief: snap }));
  }, []);

  const setStockLiveOverlay = useCallback((overlay: LiveGroundedStockOverlay) => {
    setPersisted((prev) => ({
      ...prev,
      liveOverlays: { ...prev.liveOverlays, [overlay.symbol]: overlay },
    }));
  }, []);

  const setCustomVirtualCash = useCallback(
    (newCash: number) => {
      const clamped = Math.max(5000, Math.min(10000000, Math.round(newCash)));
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
      const st = stockMapRef.current[order.symbol];
      if (!st) return { ok: false, error: 'Invalid NSE stock symbol.' };
      const qty = Math.floor(order.qty);
      if (qty <= 0) return { ok: false, error: 'Quantity must be at least 1 share.' };
      const cost = qty * order.entryPrice;
      if (cost > persisted.paperCash) {
        return {
          ok: false,
          error: `Insufficient virtual cash. Required ${formatINR(cost)}, available ${formatINR(persisted.paperCash)}.`,
        };
      }

      const newPos: PaperPosition = {
        id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: st.seed.symbol,
        name: st.seed.name,
        tradeType: order.tradeType,
        qty,
        entryPrice: Number(order.entryPrice.toFixed(2)),
        stopLoss: Number(order.stopLoss.toFixed(2)),
        target: Number(order.target.toFixed(2)),
        autoTrigger: order.autoTrigger,
        openedAt: Date.now(),
        setupScore: st.analysis.score,
      };

      setPersisted((prev) => ({
        ...prev,
        paperCash: Number((prev.paperCash - cost).toFixed(2)),
        positions: [newPos, ...prev.positions],
      }));
      pushToast(
        `Paper Buy Executed · ${order.symbol}`,
        `Bought ${qty} shares @ ${formatINR(order.entryPrice)} (${order.tradeType})`,
        'emerald'
      );
      return { ok: true };
    },
    [persisted.paperCash, pushToast]
  );

  const togglePositionAutoTrigger = useCallback((positionId: string) => {
    setPersisted((prev) => ({
      ...prev,
      positions: prev.positions.map((p) => (p.id === positionId ? { ...p, autoTrigger: !p.autoTrigger } : p)),
    }));
  }, []);

  const toggleWatchlist = useCallback(
    (symbol: string) => {
      setPersisted((prev) => {
        const exists = prev.watchlist.includes(symbol);
        const next = exists ? prev.watchlist.filter((s) => s !== symbol) : [symbol, ...prev.watchlist];
        return { ...prev, watchlist: next };
      });
    },
    []
  );

  const addAlert = useCallback(
    (symbol: string, type: CustomAlert['type'], threshold: number) => {
      const alert: CustomAlert = {
        id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        symbol,
        type,
        threshold,
        active: true,
        triggered: false,
        createdAt: Date.now(),
      };
      setPersisted((prev) => ({ ...prev, alerts: [alert, ...prev.alerts] }));
      pushToast('Alert Created', `Watching ${symbol} (${type.replace('_', ' ')} ${threshold})`, 'indigo');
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
    setPersisted((prev) => ({ ...prev, chatMessages: DEFAULT_CHAT }));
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
        const parsed = JSON.parse(raw);
        const payload = parsed?.data ?? parsed;
        if (!payload || typeof payload.paperCash !== 'number' || !Array.isArray(payload.watchlist)) {
          return { ok: false, error: 'Invalid BharatQuant backup JSON structure.' };
        }
        const defaults = createDefaultPersistedState();
        setPersisted({
          ...defaults,
          ...payload,
          profile: { ...defaults.profile, ...(payload.profile ?? {}) },
        });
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
    setPersisted(fresh);
    pushToast('Demo Data Restored', 'Reset to ₹1,00,000 Paper Portfolio & default NSE Watchlist.', 'amber');
  }, [pushToast]);

  const value: AppContextValue = {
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
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
