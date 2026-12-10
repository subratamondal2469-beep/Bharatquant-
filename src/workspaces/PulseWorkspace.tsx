import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Globe,
  RefreshCw,
  Star,
  TrendingDown,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NSE_SECTORS } from '../data/nseUniverse';
import { buildTradeSetup, formatCr, formatINR, formatSignedPct } from '../engine/quantMath';
import {
  fetchLiveFiiDii,
  fetchLiveMarketBrief,
  formatMinutesAgo,
} from '../services/geminiService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  BuyerSellerMeter,
  CitationLinks,
  MMIGauge,
  MiniSparkline,
  ScoreRing,
  SebiDisclaimer,
  getVerdictStyle,
} from '../components/MarketWidgets';
import { ComputedStock, SectorName, TradingStyle } from '../types';

function formatSignedCr(val: number): string {
  if (!Number.isFinite(val) || Object.is(val, -0) || val === 0) return formatCr(0);
  return val > 0 ? `+${formatCr(val)}` : formatCr(val);
}

export const PulseWorkspace: React.FC = () => {
  const {
    stocks,
    benchmarks,
    fiiDii,
    setFiiDii,
    marketBrief,
    setMarketBrief,
    profile,
    openAnalyzer,
    openScannerForSector,
    watchlist,
    toggleWatchlist,
    pushToast,
  } = useApp();

  const isOnline = useOnlineStatus();
  const [styleFilter, setStyleFilter] = useState<'All' | TradingStyle>('All');
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [hasSyncedBrief, setHasSyncedBrief] = useState(false);
  const [loadingFii, setLoadingFii] = useState(false);
  const [fiiError, setFiiError] = useState<string | null>(null);
  const [hasSyncedFii, setHasSyncedFii] = useState(false);

  // Market breadth & MMI derived mathematically from the NSE universe + India VIX
  const marketStats = useMemo(() => {
    const total = Math.max(1, stocks.length);
    const advances = stocks.filter((s) => s.changePct >= 0).length;
    const declines = stocks.length - advances;
    const avgBuyerPct = Math.round(
      stocks.reduce((sum, s) => sum + s.analysis.buyerPressurePct, 0) / total
    );
    const avgScore = stocks.reduce((sum, s) => sum + s.analysis.score, 0) / total;
    const vix = benchmarks.find((b) => b.id === 'indiavix')?.value ?? 13.4;

    // MMI combines breadth, average buyer momentum, and VIX inverse
    const breadthScore = (advances / total) * 100;
    const vixFactor = Math.max(20, Math.min(85, 95 - vix * 2.4));
    const mmi = Number((breadthScore * 0.4 + avgBuyerPct * 0.35 + vixFactor * 0.25).toFixed(1));

    // Educational PCR derived from breadth & momentum
    const pcr = Number((0.72 + (advances / total) * 0.65).toFixed(2));
    const pcrMood: 'Overheated' | 'Bullish' | 'Neutral' | 'Cautious' =
      pcr > 1.3
        ? 'Overheated'
        : pcr >= 0.95
          ? 'Bullish'
          : pcr >= 0.85
            ? 'Neutral'
            : 'Cautious';

    return { advances, declines, avgBuyerPct, avgScore, mmi, pcr, pcrMood };
  }, [stocks, benchmarks]);

  // Top 6 High-Confluence Picks filtered cleanly by style without silently hiding filter results
  const { matchedPicks, fallbackPicks } = useMemo(() => {
    const sorted = [...stocks].sort((a, b) => b.analysis.score - a.analysis.score);
    if (styleFilter === 'All') {
      return { matchedPicks: sorted.slice(0, 6), fallbackPicks: [] as ComputedStock[] };
    }
    const matched = sorted.filter((s) => s.analysis.bestStyle === styleFilter);
    if (matched.length >= 3) {
      return { matchedPicks: matched.slice(0, 6), fallbackPicks: [] as ComputedStock[] };
    }
    const matchedSet = new Set(matched.map((s) => s.seed.symbol));
    const extras = sorted
      .filter((s) => !matchedSet.has(s.seed.symbol))
      .slice(0, Math.max(0, 6 - matched.length));
    return { matchedPicks: matched, fallbackPicks: extras };
  }, [stocks, styleFilter]);

  // Sector heatmap aggregation across all 9 NSE sectors
  const sectorHeatmap = useMemo(() => {
    return NSE_SECTORS.map((sector: SectorName) => {
      const members = stocks.filter((s) => s.seed.sector === sector);
      const avgPct =
        members.length > 0
          ? Number((members.reduce((sum, s) => sum + s.changePct, 0) / members.length).toFixed(2))
          : 0;
      const topStock = [...members].sort((a, b) => b.analysis.score - a.analysis.score)[0];
      return {
        sector,
        count: members.length,
        avgPct,
        topSymbol: topStock?.seed.symbol ?? '—',
        topScore: topStock?.analysis.score ?? 0,
      };
    });
  }, [stocks]);

  const handleFetchBrief = async (force = false) => {
    if (!isOnline) {
      setBriefError('You are offline. Reconnect to sync today’s live Dalal Street brief.');
      return;
    }
    setLoadingBrief(true);
    setBriefError(null);
    try {
      const { data, fromCache, isStale } = await fetchLiveMarketBrief(profile.language, force);
      setMarketBrief(data);
      setHasSyncedBrief(true);
      const trulyGrounded = data.isLiveGrounded === true && data.sources.length > 0;
      if (fromCache && isStale) {
        pushToast(
          'Stale Cached Market Brief',
          'Showing last saved snapshot while live search is temporarily unavailable.',
          'amber'
        );
      } else if (fromCache) {
        pushToast(
          'Loaded Cached Market Brief',
          'Served from cache shield to conserve free-tier quota.',
          'indigo'
        );
      } else if (trulyGrounded) {
        pushToast(
          'Live Dalal Street Brief Synced',
          'Grounded via Gemini Google Search.',
          'indigo'
        );
      } else {
        pushToast(
          'AI Market Brief Updated',
          'AI Context (Non-Grounded Fallback) — live search citations unavailable.',
          'amber'
        );
      }
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to fetch live brief.');
    } finally {
      setLoadingBrief(false);
    }
  };

  const handleFetchFiiDii = async (force = false) => {
    if (!isOnline) {
      setFiiError('You are offline. Reconnect to sync live NSE FII/DII data.');
      return;
    }
    setLoadingFii(true);
    setFiiError(null);
    try {
      const { data, fromCache, isStale } = await fetchLiveFiiDii(force);
      setFiiDii(data);
      setHasSyncedFii(true);
      const trulyGrounded = data.isLiveGrounded === true && data.sources.length > 0;
      if (fromCache && isStale) {
        pushToast(
          'Stale Cached FII/DII Flow',
          `Last saved snapshot · FII ${formatSignedCr(data.fiiNetCr)} · DII ${formatSignedCr(data.diiNetCr)}`,
          'amber'
        );
      } else if (fromCache) {
        pushToast(
          'Loaded Cached FII/DII Flow',
          `FII ${formatSignedCr(data.fiiNetCr)} · DII ${formatSignedCr(data.diiNetCr)}`,
          'indigo'
        );
      } else if (trulyGrounded) {
        pushToast(
          'Live FII/DII Data Synced',
          `Grounded via Gemini Google Search · FII ${formatSignedCr(data.fiiNetCr)} · DII ${formatSignedCr(data.diiNetCr)}`,
          'emerald'
        );
      } else {
        pushToast(
          'AI Context FII/DII Updated',
          `AI Context (Non-Grounded Fallback) · FII ${formatSignedCr(data.fiiNetCr)} · DII ${formatSignedCr(data.diiNetCr)}`,
          'amber'
        );
      }
    } catch (err) {
      setFiiError(err instanceof Error ? err.message : 'Unable to sync FII/DII data.');
    } finally {
      setLoadingFii(false);
    }
  };

  const netInstitutional = fiiDii.fiiNetCr + fiiDii.diiNetCr;
  const fiiTrulyGrounded = fiiDii.isLiveGrounded === true && fiiDii.sources.length > 0;
  const fiiIsFallback = !fiiTrulyGrounded && (hasSyncedFii || fiiDii.isLiveGrounded === true);
  const fiiSyncedState = hasSyncedFii || fiiTrulyGrounded;

  const briefTrulyGrounded = marketBrief.isLiveGrounded === true && marketBrief.sources.length > 0;
  const briefIsFallback = !briefTrulyGrounded && (hasSyncedBrief || marketBrief.isLiveGrounded === true);
  const briefSyncedState = hasSyncedBrief || briefTrulyGrounded;

  const renderStockCard = (s: ComputedStock) => {
    const isWatched = watchlist.includes(s.seed.symbol);
    const vStyle = getVerdictStyle(s.analysis.verdict);
    const spark = s.candles1D.slice(-18).map((c) => c.close);
    const cardSetup =
      styleFilter === 'All'
        ? s.analysis.setup
        : buildTradeSetup(
            s.price,
            s.indicators,
            s.analysis.score,
            s.analysis.verdict,
            profile,
            styleFilter
          );

    return (
      <div
        key={s.seed.symbol}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between hover:border-indigo-500/40 transition-colors"
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{s.seed.symbol}</h3>
                <span className={`text-[11px] font-bold ${vStyle.text}`}>{s.analysis.verdict}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {s.seed.sector} · Del {s.seed.fundamentals.deliveryPct.toFixed(0)}% · {cardSetup.style}
              </div>
            </div>
            <ScoreRing score={s.analysis.score} size={50} strokeWidth={4} />
          </div>

          {/* Price + Sparkline */}
          <div className="flex items-center justify-between gap-2 mt-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="font-mono-num">
              <div className="text-lg font-bold text-slate-900 dark:text-white">{formatINR(s.price)}</div>
              <div
                className={`text-xs font-semibold flex items-center gap-1 ${
                  s.changePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {s.changePct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                {formatSignedPct(s.changePct)}
              </div>
            </div>
            <MiniSparkline values={spark} positive={s.changePct >= 0} width={96} height={32} />
          </div>

          {/* Quick Setup Strip (dynamic per active styleFilter) */}
          <div className="grid grid-cols-4 gap-1.5 py-3 text-center font-mono-num">
            <div>
              <div className="text-[10px] text-slate-400">Entry</div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{formatINR(s.price, 0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-red-400">SL</div>
              <div className="text-xs font-semibold text-red-500">{formatINR(cardSetup.stopLoss, 0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-emerald-400">Target</div>
              <div className="text-xs font-semibold text-emerald-500">{formatINR(cardSetup.target1, 0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-indigo-400">R:R</div>
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                1:{cardSetup.riskReward.toFixed(1)}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => openAnalyzer(s.seed.symbol)}
            className="flex-1 h-9 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Deep Analyze
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleWatchlist(s.seed.symbol)}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
              isWatched
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-amber-400 text-amber-400' : ''}`} />
            {isWatched ? 'Saved' : 'Watch'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Indian Market Pulse
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Live NSE breadth, institutional cash flows, sectoral rotation, and highest-confluence setups.
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
          {stocks.length} NSE Leaders · Profile: <strong className="text-slate-800 dark:text-slate-200">{profile.style}</strong> ({profile.riskPct}% risk)
        </div>
      </div>

      {/* 1. Live Market Pulse & Institutional Flow Bento (4 Cards) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: MMI Gauge */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">Market Mood Index (MMI)</h2>
            <span className="text-[11px] text-slate-400">NSE Pulse</span>
          </div>
          <MMIGauge value={marketStats.mmi} />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center mt-2">
            Derived from NSE breadth, order flow &amp; India VIX.
          </p>
        </div>

        {/* Card 2: Live Buyers vs Sellers Volume Pressure */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">Buyers vs. Sellers Pressure</h2>
              <span className="text-[11px] font-mono-num text-emerald-500 font-semibold">Live</span>
            </div>
            <BuyerSellerMeter buyerPct={marketStats.avgBuyerPct} />
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">High-Delivery Leaders (&gt;58%)</span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {stocks.filter((s) => s.seed.fundamentals.deliveryPct >= 58).length} / {stocks.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Volume Breakouts (&gt;1.8x)</span>
                <span className="font-mono-num font-semibold text-indigo-600 dark:text-indigo-400">
                  {stocks.filter((s) => s.indicators.latestVolumeRatio >= 1.8).length} stocks
                </span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-3">
            {marketStats.avgBuyerPct >= 55
              ? 'Net buyer control across NIFTY heavyweights.'
              : 'Balanced tug-of-war; stay selective near support.'}
          </p>
        </div>

        {/* Card 3: FII vs DII Net Activity */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">FII vs. DII Net Cash</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loadingFii || !isOnline}
                  title={!isOnline ? 'Reconnect to sync live FII/DII flows' : undefined}
                  onClick={() => handleFetchFiiDii(false)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {!isOnline ? (
                    <WifiOff className="w-3 h-3" />
                  ) : (
                    <RefreshCw className={`w-3 h-3 ${loadingFii ? 'animate-spin' : ''}`} />
                  )}
                  {!isOnline ? 'Offline' : loadingFii ? 'Syncing…' : 'Sync Live'}
                </button>
                {fiiSyncedState && isOnline && (
                  <button
                    type="button"
                    disabled={loadingFii}
                    onClick={() => handleFetchFiiDii(true)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50"
                  >
                    Refresh
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-2.5">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200/70 dark:border-slate-800/80">
                <div className="text-[10px] text-slate-500">FII Net</div>
                <div
                  className={`font-mono-num text-sm font-bold ${
                    fiiDii.fiiNetCr >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatSignedCr(fiiDii.fiiNetCr)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200/70 dark:border-slate-800/80">
                <div className="text-[10px] text-slate-500">DII Net</div>
                <div
                  className={`font-mono-num text-sm font-bold ${
                    fiiDii.diiNetCr >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatSignedCr(fiiDii.diiNetCr)}
                </div>
              </div>
            </div>

            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-snug">
              Net Flow:{' '}
              <span className={`font-mono-num font-bold ${netInstitutional >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {formatSignedCr(netInstitutional)}
              </span>{' '}
              — {fiiDii.interpretation.slice(0, 115)}
              {fiiDii.interpretation.length > 115 ? '…' : ''}
            </div>
            {fiiError && <p className="text-[11px] text-red-500 mt-1">{fiiError}</p>}
          </div>

          <div className="text-[10px] text-slate-400 mt-2 flex items-center justify-between">
            <span className={`truncate ${fiiIsFallback ? 'text-amber-500' : ''}`}>
              {fiiTrulyGrounded
                ? `Live Grounded · ${formatMinutesAgo(fiiDii.updatedAt)}`
                : fiiIsFallback
                  ? `AI Context (Non-Grounded Fallback) · ${formatMinutesAgo(fiiDii.updatedAt)}`
                  : fiiDii.dateLabel}
            </span>
          </div>
          <CitationLinks sources={fiiDii.sources} label="FII/DII Sources" />
        </div>

        {/* Card 4: NIFTY PCR & Advance/Decline */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">NIFTY PCR &amp; Breadth</h2>
              <span
                className={`text-[11px] font-semibold ${
                  marketStats.pcrMood === 'Bullish'
                    ? 'text-emerald-500'
                    : marketStats.pcrMood === 'Overheated'
                      ? 'text-amber-500'
                      : marketStats.pcrMood === 'Cautious'
                        ? 'text-red-500'
                        : 'text-slate-400'
                }`}
              >
                {marketStats.pcrMood}
              </span>
            </div>

            <div className="flex items-baseline justify-between mb-3">
              <div>
                <div className="text-[11px] text-slate-500">Educational PCR</div>
                <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {marketStats.pcr.toFixed(2)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500">Advance / Decline</div>
                <div className="font-mono-num text-sm font-bold">
                  <span className="text-emerald-500">{marketStats.advances} Adv</span>
                  <span className="text-slate-400 mx-1">/</span>
                  <span className="text-red-500">{marketStats.declines} Dec</span>
                </div>
              </div>
            </div>

            <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
              <div
                className="bg-emerald-500 transition-all duration-500"
                style={{ width: `${(marketStats.advances / Math.max(1, stocks.length)) * 100}%` }}
              />
              <div
                className="bg-red-500 transition-all duration-500"
                style={{ width: `${(marketStats.declines / Math.max(1, stocks.length)) * 100}%` }}
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-3">
            &lt;0.85 Cautious · 0.85–0.94 Neutral · 0.95–1.30 Bullish · &gt;1.30 Overheated.
          </p>
        </div>
      </section>

      {/* 2. Top AI High-Confidence Picks ("Best Setups For Your Profile") */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Best Setups For Your Profile
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Top NSE stocks ranked by mathematical 3-Pillar AI Confluence Score
              {styleFilter !== 'All' ? ` · Recalculated with ${styleFilter} Entry/SL/Target levels` : ''}.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar max-w-full">
            {(['All', 'Intraday', 'Swing', 'Positional', 'Long-Term'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStyleFilter(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  styleFilter === tab
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {matchedPicks.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {matchedPicks.map(renderStockCard)}
          </div>
        )}

        {styleFilter !== 'All' && fallbackPicks.length > 0 && (
          <div className={matchedPicks.length > 0 ? 'mt-4' : ''}>
            <div className="mb-3 px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              {matchedPicks.length === 0
                ? `No NSE leaders currently classify as primary ${styleFilter} setups — showing top confluence stocks below recalculated with ${styleFilter} risk levels.`
                : `Showing ${matchedPicks.length} primary ${styleFilter} match${matchedPicks.length === 1 ? '' : 'es'} above · Additional high-confluence leaders below recalculated with ${styleFilter} risk levels.`}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {fallbackPicks.map(renderStockCard)}
            </div>
          </div>
        )}
      </section>

      {/* 3. NSE Sector Heatmap Grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">NSE Sector Heatmap</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any NSE sector to open the AI Scanner pre-filtered to its constituent leaders.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
          {sectorHeatmap.map((item) => {
            const strongUp = item.avgPct >= 1.2;
            const up = item.avgPct >= 0;
            const bgClass = strongUp
              ? 'bg-emerald-500/18 border-emerald-500/40 hover:bg-emerald-500/25'
              : up
              ? 'bg-emerald-500/8 border-emerald-500/25 hover:bg-emerald-500/15'
              : item.avgPct <= -1.2
              ? 'bg-red-500/18 border-red-500/40 hover:bg-red-500/25'
              : 'bg-red-500/8 border-red-500/25 hover:bg-red-500/15';

            return (
              <button
                key={item.sector}
                type="button"
                onClick={() => openScannerForSector(item.sector)}
                className={`p-3 rounded-xl border text-left transition-colors ${bgClass}`}
              >
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">{item.sector}</div>
                <div
                  className={`font-mono-num text-sm font-extrabold mt-1 ${
                    up ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatSignedPct(item.avgPct)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                  Lead: {item.topSymbol} ({item.topScore})
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. AI Daily Dalal Street Brief Card */}
      <section className="rounded-xl border border-indigo-500/25 bg-white dark:bg-[#111827] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 mb-1">
              {briefIsFallback ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>AI Daily Dalal Street Brief</span>
              <span className="text-slate-400 font-normal">·</span>
              <span
                className={`font-normal ${
                  briefIsFallback ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {briefTrulyGrounded
                  ? `Live Grounded · Updated ${formatMinutesAgo(marketBrief.updatedAt)}`
                  : briefIsFallback
                    ? `AI Context (Non-Grounded Fallback) · Updated ${formatMinutesAgo(marketBrief.updatedAt)}`
                    : 'Baseline Brief (Tap to Ground Live)'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{marketBrief.headline}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={loadingBrief || !isOnline}
              title={!isOnline ? 'Reconnect to fetch live market brief' : undefined}
              onClick={() => handleFetchBrief(false)}
              className="min-h-9 py-2 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-55 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors text-center"
            >
              {!isOnline ? (
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingBrief ? 'animate-spin' : ''}`} />
              )}
              <span>
                {!isOnline
                  ? 'Offline · Live Brief Unavailable'
                  : loadingBrief
                    ? 'Searching NSE Live…'
                    : 'Live Market Brief (AI Search)'}
              </span>
            </button>
            {briefSyncedState && (
              <button
                type="button"
                disabled={loadingBrief || !isOnline}
                onClick={() => handleFetchBrief(true)}
                className="min-h-9 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {!isOnline ? 'Offline' : 'Refresh Live'}
              </button>
            )}
          </div>
        </div>

        {briefError && (
          <div className="mb-3 p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-400">
            {briefError}
          </div>
        )}

        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-4">
          {marketBrief.summary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200/70 dark:border-slate-800/80">
            <div className="font-semibold text-slate-900 dark:text-white mb-1">NIFTY / SENSEX Drivers</div>
            <div className="text-slate-600 dark:text-slate-400 leading-relaxed">{marketBrief.niftyDriver}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200/70 dark:border-slate-800/80">
            <div className="font-semibold text-slate-900 dark:text-white mb-1">Sectoral Leadership</div>
            <div className="text-slate-600 dark:text-slate-400 leading-relaxed">{marketBrief.sectorFocus}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200/70 dark:border-slate-800/80">
            <div className="font-semibold text-slate-900 dark:text-white mb-1">Global &amp; RBI Cues</div>
            <div className="text-slate-600 dark:text-slate-400 leading-relaxed">{marketBrief.globalRbiCues}</div>
          </div>
        </div>

        <CitationLinks sources={marketBrief.sources} label="Google Search Grounding Citations" />
      </section>

      <SebiDisclaimer />
    </div>
  );
};
