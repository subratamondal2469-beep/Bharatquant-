import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  RefreshCw,
  Star,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildTradeSetup,
  computeAllIndicators,
  formatCr,
  formatINR,
  formatSignedPct,
  generateOHLCVCandles,
} from '../engine/quantMath';
import {
  ApiRequestError,
  fetchFastStockExplanation,
  fetchLiveStockScan,
  formatMinutesAgo,
} from '../services/geminiService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { InteractiveChart } from '../components/InteractiveChart';
import {
  BuyerSellerMeter,
  CitationLinks,
  ScoreRing,
  SebiDisclaimer,
  getVerdictStyle,
} from '../components/MarketWidgets';
import { ExplanationMode, PillarItem, Timeframe, TradingStyle } from '../types';

export const AnalyzeWorkspace: React.FC = () => {
  const {
    selectedSymbol,
    stockMap,
    profile,
    watchlist,
    toggleWatchlist,
    openPaperOrderModal,
    setAlertModalSymbol,
    openAiGuruWithPrompt,
    setStockLiveOverlay,
    pushToast,
  } = useApp();

  const isOnline = useOnlineStatus();
  const stock = stockMap[selectedSymbol] ?? Object.values(stockMap)[0] ?? null;
  const currentSymbol = stock?.seed.symbol ?? '';

  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [setupStyle, setSetupStyle] = useState<TradingStyle>(profile.style);
  const [expandedPillar, setExpandedPillar] = useState<'tech' | 'fund' | 'sent'>('tech');
  const [explainLang, setExplainLang] = useState<ExplanationMode>(profile.language);

  const [scanningLive, setScanningLive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [aiQuickExplain, setAiQuickExplain] = useState<string | null>(null);
  const [loadingExplain, setLoadingExplain] = useState(false);

  const activeSymbolRef = useRef<string>(currentSymbol);
  activeSymbolRef.current = currentSymbol;

  const stockRef = useRef(stock);
  stockRef.current = stock;

  const scanAbortRef = useRef<AbortController | null>(null);
  const explainAbortRef = useRef<AbortController | null>(null);

  // Reset per-stock AI state and cancel in-flight requests whenever selectedSymbol changes or component unmounts
  useEffect(() => {
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    explainAbortRef.current?.abort();
    explainAbortRef.current = null;

    setAiQuickExplain(null);
    setScanError(null);
    setScanningLive(false);
    setLoadingExplain(false);

    return () => {
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      explainAbortRef.current?.abort();
      explainAbortRef.current = null;
    };
  }, [selectedSymbol]);

  // Keep setupStyle & explainLang synchronized when user updates Trading Profile
  useEffect(() => {
    setSetupStyle(profile.style);
  }, [profile.style]);

  useEffect(() => {
    setExplainLang(profile.language);
    setAiQuickExplain(null);
  }, [profile.language]);

  // Baseline 240-bar non-1D candles memoized ONLY on symbol + timeframe (prevents 2.5s historical jitter)
  const baseNon1DCandles = useMemo(() => {
    const snap = stockRef.current;
    if (!snap || timeframe === '1D') return null;
    return generateOHLCVCandles(snap.seed, timeframe, snap.price, 240);
  }, [currentSymbol, timeframe]);

  // Update only the live tip candle on ticks for non-1D timeframes (matching 1D behavior)
  const chartData = useMemo(() => {
    if (!stock) return null;
    if (timeframe === '1D' || !baseNon1DCandles || baseNon1DCandles.length === 0) {
      return { candles: stock.candles1D, indicators: stock.indicators };
    }
    const updatedCandles = baseNon1DCandles.slice();
    const last = updatedCandles[updatedCandles.length - 1];
    updatedCandles[updatedCandles.length - 1] = {
      ...last,
      close: stock.price,
      high: Math.max(last.high, stock.price),
      low: Math.min(last.low, stock.price),
    };
    const tfInd = computeAllIndicators(updatedCandles);
    return { candles: updatedCandles, indicators: tfInd };
  }, [stock, timeframe, baseNon1DCandles]);

  const activeSetup = useMemo(() => {
    if (!stock) return null;
    return buildTradeSetup(
      stock.price,
      stock.indicators,
      stock.analysis.score,
      stock.analysis.verdict,
      profile,
      setupStyle
    );
  }, [stock, profile, setupStyle]);

  if (!stock || !chartData || !activeSetup) return null;

  const isWatched = watchlist.includes(stock.seed.symbol);
  const vStyle = getVerdictStyle(stock.analysis.verdict);

  const dayRangePct = Math.max(
    0,
    Math.min(100, ((stock.price - stock.dayLow) / Math.max(0.01, stock.dayHigh - stock.dayLow)) * 100)
  );
  const w52Pct = Math.max(
    0,
    Math.min(
      100,
      ((stock.price - stock.seed.week52Low) / Math.max(0.01, stock.seed.week52High - stock.seed.week52Low)) * 100
    )
  );

  const handleLiveScan = async (force = false) => {
    if (!isOnline) {
      setScanError('You are offline. Reconnect to fetch live NSE price & news.');
      return;
    }
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    const reqSymbol = stock.seed.symbol;

    setScanningLive(true);
    setScanError(null);
    try {
      const { data, fromCache, isStale } = await fetchLiveStockScan(
        reqSymbol,
        stock.seed.name,
        explainLang,
        force,
        controller.signal
      );
      if (controller.signal.aborted || activeSymbolRef.current !== reqSymbol) return;
      setStockLiveOverlay(data);

      const isGrounded = data.isLiveGrounded !== false && data.sources.length > 0;
      if (fromCache && isStale) {
        pushToast(
          `Stale Cached Scan · ${reqSymbol}`,
          `Showing last saved snapshot while live search is unavailable (${data.sentiment}).`,
          'amber'
        );
      } else {
        pushToast(
          fromCache
            ? `Cached Live Scan · ${reqSymbol}`
            : isGrounded
              ? `Live NSE Scan Complete · ${reqSymbol}`
              : `AI Context Updated · ${reqSymbol}`,
          isGrounded
            ? `News Sentiment: ${data.sentiment} (${data.sources.length} citations)`
            : `Non-grounded fallback context · Mood: ${data.sentiment}`,
          data.sentiment === 'Bullish' ? 'emerald' : data.sentiment === 'Bearish' ? 'coral' : 'indigo'
        );
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof ApiRequestError && err.isAborted)) return;
      if (activeSymbolRef.current !== reqSymbol) return;
      setScanError(err instanceof Error ? err.message : 'Live scan failed.');
    } finally {
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = null;
        setScanningLive(false);
      }
    }
  };

  const handleFastAiExplain = async () => {
    if (!isOnline) {
      setScanError('You are offline. Reconnect to generate an AI plain-language summary.');
      return;
    }
    explainAbortRef.current?.abort();
    const controller = new AbortController();
    explainAbortRef.current = controller;
    const reqSymbol = stock.seed.symbol;

    setLoadingExplain(true);
    setScanError(null);
    try {
      const res = await fetchFastStockExplanation(
        {
          symbol: reqSymbol,
          companyName: stock.seed.name,
          price: stock.price,
          score: stock.analysis.score,
          verdict: stock.analysis.verdict,
          technicalSummary: `RSI ${stock.indicators.latestRsi.toFixed(1)}, EMA20 ${stock.indicators.latestEma20}, Supertrend ${stock.indicators.latestSupertrendDir}, Vol ${stock.indicators.latestVolumeRatio}x`,
          fundamentalSummary: `P/E ${stock.seed.fundamentals.pe} vs Sector ${stock.seed.fundamentals.sectorPe}, ROE ${stock.seed.fundamentals.roe}%, Promoter ${stock.seed.fundamentals.promoterHolding}%, Pledge ${stock.seed.fundamentals.promoterPledge}%, Delivery ${stock.seed.fundamentals.deliveryPct}%`,
          setupSummary: `Entry ${activeSetup.entryLow}-${activeSetup.entryHigh}, SL ${activeSetup.stopLoss}, Target ${activeSetup.target1}, Qty ${activeSetup.suggestedQty}`,
          language: explainLang,
        },
        false,
        controller.signal
      );
      if (controller.signal.aborted || activeSymbolRef.current !== reqSymbol) return;
      setAiQuickExplain(res.explanation);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof ApiRequestError && err.isAborted)) return;
      if (activeSymbolRef.current !== reqSymbol) return;
      setScanError(err instanceof Error ? err.message : 'AI explainer unavailable.');
    } finally {
      if (explainAbortRef.current === controller) {
        explainAbortRef.current = null;
        setLoadingExplain(false);
      }
    }
  };

  const renderPillarRows = (items: PillarItem[]) => (
    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 mt-2">
      {items.map((item) => (
        <div key={item.label} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.label}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.note}</div>
          </div>
          <span
            className={`font-mono-num text-xs font-semibold whitespace-nowrap ${
              item.signal === 'bullish'
                ? 'text-emerald-600 dark:text-emerald-400'
                : item.signal === 'bearish'
                ? 'text-red-600 dark:text-red-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );

  const bullishReasons = explainLang === 'Hinglish' ? stock.analysis.bullishReasonsHi : stock.analysis.bullishReasonsEn;
  const riskWarnings = explainLang === 'Hinglish' ? stock.analysis.riskWarningsHi : stock.analysis.riskWarningsEn;
  const overlayIsGrounded = Boolean(
    stock.liveOverlay && stock.liveOverlay.isLiveGrounded !== false && stock.liveOverlay.sources.length > 0
  );

  return (
    <div className="space-y-5">
      {/* 1. Sticky Stock Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {stock.seed.symbol}
              </h1>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                NSE · {stock.seed.sector} · {stock.seed.capSize} · MCap {formatCr(stock.seed.fundamentals.marketCapCr)}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">{stock.seed.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">{stock.seed.about}</p>
          </div>

          <div className="flex flex-wrap items-end lg:flex-col lg:items-end justify-between gap-2 shrink-0">
            <div className="font-mono-num">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                {formatINR(stock.price)}
              </div>
              <div
                className={`text-xs sm:text-sm font-bold ${
                  stock.change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {stock.change >= 0 ? '+' : ''}
                {formatINR(stock.change)} ({formatSignedPct(stock.changePct)})
              </div>
            </div>
          </div>
        </div>

        {/* Day Low-High & 52W Low-High Range Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <div className="flex justify-between text-[11px] font-mono-num text-slate-500 mb-1">
              <span>Day Low {formatINR(stock.dayLow)}</span>
              <span>Day High {formatINR(stock.dayHigh)}</span>
            </div>
            <div className="relative h-1.5 rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-indigo-500 border-2 border-white dark:border-[#111827]"
                style={{ left: `calc(${dayRangePct}% - 5px)` }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-mono-num text-slate-500 mb-1">
              <span>52W Low {formatINR(stock.seed.week52Low)}</span>
              <span>52W High {formatINR(stock.seed.week52High)}</span>
            </div>
            <div className="relative h-1.5 rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#111827]"
                style={{ left: `calc(${w52Pct}% - 5px)` }}
              />
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button
            type="button"
            disabled={scanningLive || !isOnline}
            title={!isOnline ? 'Reconnect to the internet to run Live AI Search' : undefined}
            onClick={() => handleLiveScan(false)}
            className="h-10 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-55 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {!isOnline ? (
              <WifiOff className="w-3.5 h-3.5" />
            ) : (
              <RefreshCw className={`w-3.5 h-3.5 ${scanningLive ? 'animate-spin' : ''}`} />
            )}
            {!isOnline
              ? 'Offline · Live Search Unavailable'
              : scanningLive
                ? 'Scanning Live NSE News…'
                : 'Fetch Live NSE Price & News (AI Search)'}
          </button>

          {stock.liveOverlay && (
            <button
              type="button"
              disabled={scanningLive || !isOnline}
              title={!isOnline ? 'Offline' : undefined}
              onClick={() => handleLiveScan(true)}
              className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {!isOnline ? 'Offline' : 'Refresh Live'}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              openPaperOrderModal({
                symbol: stock.seed.symbol,
                qty: activeSetup.suggestedQty,
                entryPrice: stock.price,
                stopLoss: activeSetup.stopLoss,
                target: activeSetup.target1,
                tradeType: setupStyle === 'Intraday' ? 'Intraday' : 'Delivery',
              })
            }
            className="h-10 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            Paper Trade
          </button>

          <button
            type="button"
            onClick={() => toggleWatchlist(stock.seed.symbol)}
            className={`h-10 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              isWatched
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-amber-400 text-amber-400' : ''}`} />
            {isWatched ? 'In Watchlist' : 'Watchlist'}
          </button>

          <button
            type="button"
            onClick={() => setAlertModalSymbol(stock.seed.symbol)}
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5" />
            Alert
          </button>

          <button
            type="button"
            onClick={() =>
              openAiGuruWithPrompt(
                `Analyze ${stock.seed.symbol} (${stock.seed.name}) right now with latest NSE news, technicals, Indian fundamentals, and exact entry/SL plan for my ₹${profile.capital.toLocaleString('en-IN')} capital.`
              )
            }
            className="h-10 px-3 rounded-lg border border-indigo-500/35 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Bot className="w-3.5 h-3.5" />
            Ask AI Guru
          </button>
        </div>

        {/* Live Grounded / Fallback Banner */}
        {scanError && (
          <div className="mt-3 p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-400">
            {scanError}
          </div>
        )}

        {stock.liveOverlay && (
          <div
            className={`mt-4 p-3.5 rounded-xl border ${
              overlayIsGrounded
                ? 'bg-indigo-500/8 border-indigo-500/25'
                : 'bg-amber-500/8 border-amber-500/25'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
              <div
                className={`flex items-center gap-1.5 font-semibold ${
                  overlayIsGrounded
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {overlayIsGrounded ? (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>Live Grounded · Updated {formatMinutesAgo(stock.liveOverlay.updatedAt)}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>AI Context (Non-Grounded Fallback) · Updated {formatMinutesAgo(stock.liveOverlay.updatedAt)}</span>
                  </>
                )}
              </div>
              <span
                className={`font-bold ${
                  stock.liveOverlay.sentiment === 'Bullish'
                    ? 'text-emerald-500'
                    : stock.liveOverlay.sentiment === 'Bearish'
                    ? 'text-red-500'
                    : 'text-amber-500'
                }`}
              >
                Live News Mood: {stock.liveOverlay.sentiment}
              </span>
            </div>
            {stock.liveOverlay.livePriceNote && (
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1">
                {stock.liveOverlay.livePriceNote}
              </div>
            )}
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{stock.liveOverlay.liveSummary}</p>
            {stock.liveOverlay.keyDrivers.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                {stock.liveOverlay.keyDrivers.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
            <CitationLinks sources={stock.liveOverlay.sources} label="Live NSE News Citations" />
          </div>
        )}
      </section>

      {/* 2. Interactive Multi-Timeframe Chart Module */}
      <InteractiveChart
        candles={chartData.candles}
        indicators={chartData.indicators}
        setup={activeSetup}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
      />

      {/* 3 & 4. 2-Column Split: 3-Pillar AI Confluence Engine + Personalized Trade Setup Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: AI 3-Pillar Confluence Engine (7 cols) */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <ScoreRing score={stock.analysis.score} size={88} strokeWidth={6} label="/ 100" />
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">AI 3-Pillar Confluence</div>
                <div className={`text-xl font-extrabold mt-0.5 ${vStyle.text}`}>{stock.analysis.verdict}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Probability score derived strictly from chart indicators, Indian fundamentals &amp; flow.
                </div>
              </div>
            </div>
          </div>

          {/* 3 Pillar Score Bars */}
          <div className="grid grid-cols-3 gap-2.5 my-4">
            {(
              [
                { id: 'tech' as const, label: 'Technical', weight: '45%', score: stock.analysis.technicalScore },
                { id: 'fund' as const, label: 'Fundamentals', weight: '35%', score: stock.analysis.fundamentalScore },
                { id: 'sent' as const, label: 'Sentiment & Flow', weight: '20%', score: stock.analysis.sentimentScore },
              ] as const
            ).map((p) => {
              const active = expandedPillar === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExpandedPillar(p.id)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/8'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate">{p.label}</span>
                    <span>{p.weight}</span>
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">{p.score}</span>
                    {active ? <ChevronUp className="w-3.5 h-3.5 text-indigo-500" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Expanded Pillar Evidence */}
          <div>
            {expandedPillar === 'tech' && renderPillarRows(stock.analysis.technicalItems)}
            {expandedPillar === 'fund' && renderPillarRows(stock.analysis.fundamentalItems)}
            {expandedPillar === 'sent' && (
              <div className="space-y-3">
                <BuyerSellerMeter buyerPct={stock.analysis.buyerPressurePct} />
                {renderPillarRows(stock.analysis.sentimentItems)}
              </div>
            )}
          </div>
        </section>

        {/* Right: Personalized AI Trade Setup Card (5 cols) */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Personalized AI Trade Setup</h2>
              <p className="text-xs text-slate-500">Auto-scaled to your {formatINR(profile.capital, 0)} capital</p>
            </div>
            <span className="font-mono-num text-xs font-bold text-indigo-600 dark:text-indigo-400">
              R:R 1:{activeSetup.riskReward.toFixed(2)}
            </span>
          </div>

          {/* Style Switcher */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16] mb-4">
            {(['Intraday', 'Swing', 'Positional', 'Long-Term'] as TradingStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSetupStyle(st)}
                className={`py-1.5 px-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  setupStyle === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Levels Grid */}
          <div className="grid grid-cols-2 gap-2.5 font-mono-num mb-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200/80 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Buy Zone (₹)</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {formatINR(activeSetup.entryLow, 1)} – {formatINR(activeSetup.entryHigh, 1)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-red-500/8 border border-red-500/25">
              <div className="text-[11px] text-red-500">Strict Stop-Loss</div>
              <div className="text-sm font-bold text-red-600 dark:text-red-400 mt-0.5">
                {formatINR(activeSetup.stopLoss, 1)} <span className="text-[11px]">(-{activeSetup.stopLossPct}%)</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/25">
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400">Target 1 (Safe)</div>
              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatINR(activeSetup.target1, 1)} <span className="text-[11px]">(+{activeSetup.target1Pct}%)</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-500/8 border border-indigo-500/25">
              <div className="text-[11px] text-indigo-600 dark:text-indigo-400">Target 2 (Extended)</div>
              <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                {formatINR(activeSetup.target2, 1)} <span className="text-[11px]">(+{activeSetup.target2Pct}%)</span>
              </div>
            </div>
          </div>

          {/* Auto Position Sizing Callout */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-4">
            {activeSetup.suggestedQty > 0 ? (
              <>
                For your <strong className="font-mono-num">{formatINR(profile.capital, 0)}</strong> capital &amp;{' '}
                <strong>{profile.riskPct}%</strong> max risk (
                <strong className="font-mono-num text-red-500">{formatINR(activeSetup.maxRiskRupees, 0)}</strong>), buy{' '}
                <strong className="font-mono-num text-indigo-600 dark:text-indigo-400 text-sm">
                  {activeSetup.suggestedQty} shares
                </strong>{' '}
                (Total Cost: <strong className="font-mono-num">{formatINR(activeSetup.totalCapitalRequired, 0)}</strong>).
              </>
            ) : activeSetup.action === 'AVOID' || stock.analysis.score < 50 ? (
              <span className="text-red-500 font-medium">
                Confluence score is below threshold ({stock.analysis.score}/100). Capital preservation recommended — avoid fresh long entries until structure improves.
              </span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                {activeSetup.sizingWarning ??
                  `1 share at ${formatINR(stock.price, 1)} or the stop-loss risk exceeds your current capital/risk budget — adjust capital or risk % in Profile.`}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              openPaperOrderModal({
                symbol: stock.seed.symbol,
                qty: activeSetup.suggestedQty,
                entryPrice: stock.price,
                stopLoss: activeSetup.stopLoss,
                target: activeSetup.target1,
                tradeType: setupStyle === 'Intraday' ? 'Intraday' : 'Delivery',
              })
            }
            className={`w-full h-11 rounded-xl text-white text-xs sm:text-sm font-bold transition-colors ${
              activeSetup.action === 'AVOID'
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {activeSetup.action === 'AVOID'
              ? 'Paper Trade Anyway (Caution: AVOID)'
              : 'Simulate This Setup in Paper Portfolio'}
          </button>

          <SebiDisclaimer compact />
        </section>
      </div>

      {/* 5. "Why This Verdict?" AI Explanation & Risk Checklist */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Why This Verdict?</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Transparent bullish confluence reasons &amp; honest risk warnings.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16]">
              {(
                [
                  { id: 'English' as ExplanationMode, label: 'Pro English' },
                  { id: 'Hinglish' as ExplanationMode, label: 'Simple Beginner / Hinglish' },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setExplainLang(l.id);
                    setAiQuickExplain(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    explainLang === l.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loadingExplain || !isOnline}
              title={!isOnline ? 'Reconnect to generate AI summary' : undefined}
              onClick={handleFastAiExplain}
              className="h-9 px-3 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/18 text-indigo-700 dark:text-indigo-300 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {!isOnline && <WifiOff className="w-3.5 h-3.5" />}
              {!isOnline ? 'Offline' : loadingExplain ? 'Generating…' : 'AI Plain Summary'}
            </button>
          </div>
        </div>

        {aiQuickExplain && (
          <div className="mb-4 p-3.5 rounded-xl bg-indigo-500/8 border border-indigo-500/25 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
            {aiQuickExplain}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
            <h3 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-2.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Bullish Edge ({bullishReasons.length})
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {bullishReasons.map((r, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-emerald-500 font-bold">•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20">
            <h3 className="text-xs font-bold text-amber-700 dark:text-amber-400 mb-2.5 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              Key Risks &amp; Guardrails ({riskWarnings.length})
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {riskWarnings.map((r, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-amber-500 font-bold">•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
