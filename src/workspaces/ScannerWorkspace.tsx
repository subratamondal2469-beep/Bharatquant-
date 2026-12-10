import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SlidersHorizontal,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NSE_SECTORS } from '../data/nseUniverse';
import { formatINR, formatSignedPct } from '../engine/quantMath';
import { SebiDisclaimer, getScoreColor, getVerdictStyle } from '../components/MarketWidgets';
import { CapSize, ComputedStock, SectorName, Verdict } from '../types';

type PresetId =
  | 'NONE'
  | 'TOP_AI'
  | 'VOL_BREAKOUT'
  | 'OVERSOLD_REBOUND'
  | 'PROMOTER_COMPOUNDER'
  | 'INTRADAY_MOMENTUM'
  | 'HIGH_DELIVERY'
  | 'BEARISH_AVOID';

type SortKey = 'score' | 'gainers' | 'losers' | 'volume' | 'rr';

const PRESETS: Array<{ id: PresetId; label: string }> = [
  { id: 'TOP_AI', label: 'Top AI Confluence (80+)' },
  { id: 'VOL_BREAKOUT', label: 'High-Volume Breakout (>1.8x Vol)' },
  { id: 'OVERSOLD_REBOUND', label: 'Oversold Quality Rebound (RSI < 35)' },
  { id: 'PROMOTER_COMPOUNDER', label: 'Strong Promoter + Low Debt' },
  { id: 'INTRADAY_MOMENTUM', label: 'Bullish Intraday Movers' },
  { id: 'HIGH_DELIVERY', label: 'High Delivery Accumulation (>55%)' },
  { id: 'BEARISH_AVOID', label: 'Weak / Bearish Avoidance List' },
];

export const ScannerWorkspace: React.FC = () => {
  const {
    stocks,
    profile,
    scannerSectorFilter,
    setScannerSectorFilter,
    openAnalyzer,
    openPaperOrderModal,
    watchlist,
    toggleWatchlist,
  } = useApp();

  const [preset, setPreset] = useState<PresetId>('NONE');
  const [showFilters, setShowFilters] = useState(false);
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | Verdict>('ALL');
  const [priceRange, setPriceRange] = useState<'ALL' | 'UNDER_500' | '500_2000' | 'ABOVE_2000'>('ALL');
  const [capFilter, setCapFilter] = useState<'ALL' | CapSize>('ALL');
  const [minScore, setMinScore] = useState(0);
  const [rsiZone, setRsiZone] = useState<'ALL' | 'OVERSOLD' | 'NEUTRAL' | 'OVERBOUGHT'>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('score');

  const handleReset = () => {
    setPreset('NONE');
    setVerdictFilter('ALL');
    setPriceRange('ALL');
    setScannerSectorFilter('ALL');
    setCapFilter('ALL');
    setMinScore(0);
    setRsiZone('ALL');
    setSortBy('score');
  };

  const applyPreset = (id: PresetId) => {
    if (preset === id) {
      setPreset('NONE');
      return;
    }
    setPreset(id);
    setVerdictFilter('ALL');
    setPriceRange('ALL');
    setCapFilter('ALL');
    setMinScore(0);
    setRsiZone('ALL');
    if (id === 'VOL_BREAKOUT') setSortBy('volume');
    else if (id === 'INTRADAY_MOMENTUM') setSortBy('gainers');
    else if (id === 'BEARISH_AVOID') setSortBy('losers');
    else setSortBy('score');
  };

  const activeFilterCount =
    (verdictFilter !== 'ALL' ? 1 : 0) +
    (scannerSectorFilter !== 'ALL' ? 1 : 0) +
    (priceRange !== 'ALL' ? 1 : 0) +
    (capFilter !== 'ALL' ? 1 : 0) +
    (minScore > 0 ? 1 : 0) +
    (rsiZone !== 'ALL' ? 1 : 0);

  const handlePaperOrder = (s: ComputedStock) => {
    openPaperOrderModal({
      symbol: s.seed.symbol,
      qty: s.analysis.setup.suggestedQty,
      stopLoss: s.analysis.setup.stopLoss,
      target: s.analysis.setup.target1,
      tradeType: profile.style === 'Intraday' ? 'Intraday' : 'Delivery',
    });
  };

  const filtered = useMemo(() => {
    const res = stocks.filter((s) => {
      // Preset rules (strictly aligned with quantMath thresholds & labels)
      if (preset === 'TOP_AI' && s.analysis.score < 80) return false;
      if (preset === 'VOL_BREAKOUT' && (s.indicators.latestVolumeRatio < 1.8 || s.changePct < 0)) return false;
      if (preset === 'OVERSOLD_REBOUND' && (s.indicators.latestRsi >= 35 || s.seed.fundamentals.roe < 14)) return false;
      if (
        preset === 'PROMOTER_COMPOUNDER' &&
        (s.seed.fundamentals.promoterHolding < 50 || s.seed.fundamentals.debtToEquity > 0.35 || s.seed.fundamentals.promoterPledge > 2)
      )
        return false;
      if (preset === 'INTRADAY_MOMENTUM' && (s.changePct < 1.5 || s.indicators.latestVolumeRatio < 1.5)) return false;
      if (preset === 'HIGH_DELIVERY' && s.seed.fundamentals.deliveryPct <= 55) return false;
      if (preset === 'BEARISH_AVOID' && s.analysis.score >= 50) return false;

      // Advanced filter controls
      if (verdictFilter !== 'ALL' && s.analysis.verdict !== verdictFilter) return false;
      if (scannerSectorFilter !== 'ALL' && s.seed.sector !== scannerSectorFilter) return false;
      if (capFilter !== 'ALL' && s.seed.capSize !== capFilter) return false;
      if (s.analysis.score < minScore) return false;

      if (priceRange === 'UNDER_500' && s.price >= 500) return false;
      if (priceRange === '500_2000' && (s.price < 500 || s.price > 2000)) return false;
      if (priceRange === 'ABOVE_2000' && s.price <= 2000) return false;

      if (rsiZone === 'OVERSOLD' && s.indicators.latestRsi >= 35) return false;
      if (rsiZone === 'NEUTRAL' && (s.indicators.latestRsi < 35 || s.indicators.latestRsi > 72)) return false;
      if (rsiZone === 'OVERBOUGHT' && s.indicators.latestRsi <= 72) return false;

      return true;
    });

    return res.sort((a, b) => {
      switch (sortBy) {
        case 'gainers':
          return b.changePct - a.changePct;
        case 'losers':
          return a.changePct - b.changePct;
        case 'volume':
          return b.indicators.latestVolumeRatio - a.indicators.latestVolumeRatio;
        case 'rr':
          return b.analysis.setup.riskReward - a.analysis.setup.riskReward;
        case 'score':
        default:
          return b.analysis.score - a.analysis.score;
      }
    });
  }, [stocks, preset, verdictFilter, scannerSectorFilter, capFilter, minScore, priceRange, rsiZone, sortBy]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Opportunity Scanner
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Real-time mathematical NSE screener across {stocks.length} liquid leaders with Indian delivery &amp; promoter filters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-num text-xs font-semibold text-slate-600 dark:text-slate-300">
            {filtered.length} / {stocks.length} Matched
          </span>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-500/40"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Advanced Filters</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold font-mono-num">
                {activeFilterCount}
              </span>
            )}
            {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* 1. One-Tap Indian Strategy Presets */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {PRESETS.map((p) => {
          const active = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* 2. Collapsible Advanced Filter Panel */}
      {showFilters && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Verdict</label>
            <select
              value={verdictFilter}
              onChange={(e) => setVerdictFilter(e.target.value as 'ALL' | Verdict)}
              className="w-full h-9 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">All Verdicts</option>
              <option value="STRONG BUY">Strong Buy (80+)</option>
              <option value="ACCUMULATE">Accumulate / Buy (66–79)</option>
              <option value="WAIT / NEUTRAL">Watch / Wait (50–65)</option>
              <option value="AVOID / SELL">Avoid / Sell (&lt;50)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">NSE Sector</label>
            <select
              value={scannerSectorFilter}
              onChange={(e) => setScannerSectorFilter(e.target.value as 'ALL' | SectorName)}
              className="w-full h-9 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">All {NSE_SECTORS.length} Sectors</option>
              {NSE_SECTORS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Price Range (₹)</label>
            <select
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value as typeof priceRange)}
              className="w-full h-9 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">Any Price</option>
              <option value="UNDER_500">Under ₹500</option>
              <option value="500_2000">₹500 – ₹2,000</option>
              <option value="ABOVE_2000">Above ₹2,000</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Market Cap &amp; RSI Zone</label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={capFilter}
                onChange={(e) => setCapFilter(e.target.value as 'ALL' | CapSize)}
                className="h-9 px-2 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">All Caps</option>
                <option value="Large Cap">Large Cap</option>
                <option value="Mid Cap">Mid Cap</option>
              </select>
              <select
                value={rsiZone}
                onChange={(e) => setRsiZone(e.target.value as typeof rsiZone)}
                className="h-9 px-2 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">All RSI</option>
                <option value="OVERSOLD">Oversold (&lt;35)</option>
                <option value="NEUTRAL">Neutral (35–72)</option>
                <option value="OVERBOUGHT">Overbought (&gt;72)</option>
              </select>
            </div>
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
              <span>Minimum AI Confluence Score</span>
              <span className="font-mono-num text-indigo-500">{minScore}/100</span>
            </div>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="w-full h-9 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            >
              <option value="score">AI Score (High to Low)</option>
              <option value="gainers">Top Gainers (%)</option>
              <option value="losers">Top Losers (%)</option>
              <option value="volume">Volume Surge Ratio</option>
              <option value="rr">Best Risk:Reward</option>
            </select>
          </div>
        </div>
      )}

      {/* Active Sector Filter Indicator */}
      {scannerSectorFilter !== 'ALL' && (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-xs">
          <span className="text-indigo-700 dark:text-indigo-300 font-medium">
            Filtered by Sector: <strong>{scannerSectorFilter}</strong>
          </span>
          <button
            type="button"
            onClick={() => setScannerSectorFilter('ALL')}
            className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Clear Sector
          </button>
        </div>
      )}

      {/* 3. Results View: Empty State OR Desktop Table + Mobile Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center">
          <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">No NSE stocks match the current filter stack</p>
          <p className="text-xs text-slate-500 mb-4">Relax your AI score slider or reset filters to explore all {stocks.length} NSE leaders.</p>
          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0D1322]">
                    <th className="py-3 px-4">NSE Stock</th>
                    <th className="py-3 px-3 text-right">Price (₹)</th>
                    <th className="py-3 px-3 text-right">RSI (14)</th>
                    <th className="py-3 px-3 text-right">Vol Ratio</th>
                    <th className="py-3 px-3 text-right">Delivery %</th>
                    <th className="py-3 px-3 text-right">R:R</th>
                    <th className="py-3 px-4 w-44">AI Confluence Score</th>
                    <th className="py-3 px-3">Verdict</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filtered.map((s) => {
                    const watched = watchlist.includes(s.seed.symbol);
                    const vStyle = getVerdictStyle(s.analysis.verdict);
                    const isAvoid = s.analysis.verdict === 'AVOID / SELL';
                    return (
                      <tr
                        key={s.seed.symbol}
                        className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => openAnalyzer(s.seed.symbol)}
                            className="text-left group"
                          >
                            <div className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-500 transition-colors">
                              {s.seed.symbol}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                              {s.seed.sector} · {s.seed.capSize}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num">
                          <div className="font-bold text-slate-900 dark:text-white">{formatINR(s.price)}</div>
                          <div
                            className={`text-[11px] font-medium inline-flex items-center gap-0.5 ${
                              s.changePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {s.changePct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {formatSignedPct(s.changePct)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-medium text-slate-700 dark:text-slate-300">
                          {s.indicators.latestRsi.toFixed(1)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num">
                          <span
                            className={
                              s.indicators.latestVolumeRatio >= 1.8
                                ? 'font-bold text-indigo-600 dark:text-indigo-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }
                          >
                            {s.indicators.latestVolumeRatio.toFixed(2)}x
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {s.seed.fundamentals.deliveryPct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                          1:{s.analysis.setup.riskReward.toFixed(1)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${s.analysis.score}%`,
                                  backgroundColor: getScoreColor(s.analysis.score),
                                }}
                              />
                            </div>
                            <span className="font-mono-num font-bold text-slate-900 dark:text-white w-7 text-right">
                              {s.analysis.score}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`font-bold text-[11px] whitespace-nowrap ${vStyle.text}`}>
                            {s.analysis.verdict}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAnalyzer(s.seed.symbol)}
                              className="px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold whitespace-nowrap"
                            >
                              Analyze
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePaperOrder(s)}
                              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                                isAvoid
                                  ? 'border-amber-500/35 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                                  : 'border-emerald-500/35 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                              }`}
                            >
                              {isAvoid ? 'Simulate' : 'Paper Buy'}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleWatchlist(s.seed.symbol)}
                              aria-label="Toggle watchlist"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Star className={`w-3.5 h-3.5 ${watched ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((s) => {
              const watched = watchlist.includes(s.seed.symbol);
              const vStyle = getVerdictStyle(s.analysis.verdict);
              const isAvoid = s.analysis.verdict === 'AVOID / SELL';
              return (
                <div
                  key={s.seed.symbol}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{s.seed.symbol}</span>
                        <span className={`text-[11px] font-bold ${vStyle.text}`}>{s.analysis.verdict}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{s.seed.sector} · {s.seed.name}</div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{formatINR(s.price)}</div>
                      <div className={`text-[11px] font-semibold ${s.changePct >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                        {formatSignedPct(s.changePct)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono-num text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-[#090D16] rounded-lg px-2.5 py-2 border border-slate-100 dark:border-slate-800/70">
                    <div>
                      <div className="text-[10px] text-slate-400">RSI</div>
                      <strong className="text-slate-900 dark:text-white">{s.indicators.latestRsi.toFixed(1)}</strong>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Vol</div>
                      <strong className={s.indicators.latestVolumeRatio >= 1.8 ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-900 dark:text-white'}>
                        {s.indicators.latestVolumeRatio.toFixed(2)}x
                      </strong>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Del</div>
                      <strong className="text-slate-900 dark:text-white">{s.seed.fundamentals.deliveryPct.toFixed(0)}%</strong>
                    </div>
                    <div>
                      <div className="text-[10px] text-indigo-400">R:R</div>
                      <strong className="text-indigo-600 dark:text-indigo-400">1:{s.analysis.setup.riskReward.toFixed(1)}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 shrink-0">AI Score</span>
                    <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${s.analysis.score}%`, backgroundColor: getScoreColor(s.analysis.score) }}
                      />
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-white">{s.analysis.score}/100</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openAnalyzer(s.seed.symbol)}
                      className="flex-1 min-h-[44px] rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                    >
                      Analyze
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePaperOrder(s)}
                      className={`flex-1 min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                        isAvoid
                          ? 'border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                          : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                      }`}
                    >
                      {isAvoid ? 'Simulate' : 'Paper Buy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWatchlist(s.seed.symbol)}
                      aria-label="Toggle watchlist"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <Star className={`w-4 h-4 ${watched ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <SebiDisclaimer />
    </div>
  );
};
