import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Pause, Play, Search, Settings, SlidersHorizontal, Sun, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR, formatINRCompact, formatSignedPct } from '../engine/quantMath';

export const TopHeader: React.FC = () => {
  const {
    stocks,
    benchmarks,
    istStatus,
    isTickRunning,
    toggleTicks,
    openAnalyzer,
    profile,
    setShowProfileModal,
    setShowSettingsModal,
    theme,
    toggleTheme,
  } = useApp();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<number | null>(null);

  const clearBlurTimer = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearBlurTimer();
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stocks.slice(0, 6);
    return stocks
      .filter(
        (s) =>
          s.seed.symbol.toLowerCase().includes(q) ||
          s.seed.name.toLowerCase().includes(q) ||
          s.seed.sector.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [query, stocks]);

  const selectStock = (symbol: string) => {
    clearBlurTimer();
    openAnalyzer(symbol);
    setQuery('');
    setSearchFocused(false);
    inputRef.current?.blur();
  };

  const riskLabel = profile.riskPct === 1 ? 'Conservative' : profile.riskPct === 2 ? 'Balanced' : 'Aggressive';
  const compactSessionLabel =
    istStatus.session === 'LIVE'
      ? 'NSE LIVE'
      : istStatus.session === 'PRE_OPEN'
        ? 'PRE-OPEN'
        : 'SIM MODE';

  return (
    <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#090D16]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/90">
      {/* Main Compact Header Row */}
      <header className="flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 h-13">
        {/* Left: Brand & IST Live Status */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="flex items-center gap-2 shrink-0" title="BharatQuant AI">
            <div
              aria-label="BharatQuant AI"
              className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center font-extrabold text-xs tracking-tight shrink-0"
            >
              BQ
            </div>
            <span className="hidden sm:inline font-bold text-sm sm:text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              BharatQuant <span className="text-indigo-600 dark:text-indigo-400">AI</span>
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 pl-2.5 border-l border-slate-200 dark:border-slate-800 text-xs">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isTickRunning
                  ? istStatus.isMarketOpen
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-indigo-500 animate-pulse'
                  : 'bg-slate-400'
              }`}
            />
            <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">{istStatus.label}</span>
            <span className="text-slate-400 dark:text-slate-500 font-mono-num whitespace-nowrap">{istStatus.istTimeStr}</span>
            <button
              type="button"
              onClick={toggleTicks}
              title={isTickRunning ? 'Pause live market ticks' : 'Resume live market ticks'}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {isTickRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Center: Instant NSE Smart Search Bar */}
        <div className="relative flex-1 max-w-md min-w-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 sm:left-3 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => {
                clearBlurTimer();
                setSearchFocused(true);
              }}
              onBlur={() => {
                clearBlurTimer();
                blurTimerRef.current = window.setTimeout(() => {
                  blurTimerRef.current = null;
                  setSearchFocused(false);
                }, 160);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  clearBlurTimer();
                  setSearchFocused(false);
                  inputRef.current?.blur();
                } else if (e.key === 'Enter' && searchResults.length > 0) {
                  e.preventDefault();
                  selectStock(searchResults[0].seed.symbol);
                }
              }}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search NSE stocks..."
              aria-label="Search NSE stocks"
              className="w-full h-9 pl-8 pr-7 rounded-lg text-xs sm:text-sm bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onMouseDown={(e) => {
                  e.preventDefault();
                  clearBlurTimer();
                }}
                onClick={() => {
                  clearBlurTimer();
                  setQuery('');
                  setSearchFocused(true);
                  inputRef.current?.focus();
                }}
                className="absolute right-1.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchFocused && (
            <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-0 top-[54px] sm:top-10 z-50 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden max-h-80 overflow-y-auto">
              {searchResults.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">No matching NSE stocks found.</div>
              ) : (
                searchResults.map((s) => (
                  <button
                    key={s.seed.symbol}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectStock(s.seed.symbol)}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{s.seed.symbol}</span>
                        <span className="text-[11px] text-slate-400 truncate">{s.seed.sector}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{s.seed.name}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono-num">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{formatINR(s.price)}</div>
                        <div
                          className={`text-[11px] ${
                            s.changePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatSignedPct(s.changePct)}
                        </div>
                      </div>
                      <span
                        className={`font-mono-num text-[11px] font-bold px-2 py-0.5 rounded ${
                          s.analysis.score >= 80
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : s.analysis.score >= 66
                            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                            : s.analysis.score >= 50
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-red-500/15 text-red-600 dark:text-red-400'
                        }`}
                      >
                        AI {s.analysis.score}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right: Capital/Risk Profile + Theme + Settings */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="flex items-center gap-1.5 h-9 px-2 sm:px-3 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/18 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            title="Configure Trading Capital, Style & Risk Profile"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono-num">{formatINRCompact(profile.capital)}</span>
            <span className="hidden sm:inline text-indigo-500/70">·</span>
            <span className="hidden sm:inline">{riskLabel}</span>
          </button>

          <button
            type="button"
            onClick={toggleTicks}
            className="lg:hidden flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title={isTickRunning ? 'Pause simulated live ticks' : 'Play simulated live ticks'}
            aria-label="Toggle live market ticks"
          >
            {isTickRunning ? <Pause className="w-4 h-4 text-emerald-500" /> : <Play className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="hidden sm:flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Toggle Dark / Light Theme"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Settings, Backup & Install App"
            aria-label="Open settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Scrolling Indian Benchmark Ticker Strip + Compact Mobile/Tablet IST Status */}
      <div className="border-t border-slate-200/70 dark:border-slate-800/70 bg-slate-50/90 dark:bg-[#0B111E] h-8 flex items-center">
        <div className="lg:hidden flex items-center gap-1.5 px-2.5 h-full border-r border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322] shrink-0 text-[10px] font-semibold">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isTickRunning
                ? istStatus.isMarketOpen
                  ? 'bg-emerald-500 animate-pulse'
                  : 'bg-indigo-500 animate-pulse'
                : 'bg-slate-400'
            }`}
          />
          <span className="text-slate-700 dark:text-slate-200 whitespace-nowrap tracking-tight">
            {compactSessionLabel}
          </span>
          <span className="text-slate-400 dark:text-slate-500 font-mono-num whitespace-nowrap">
            {istStatus.istTimeStr}
          </span>
        </div>

        <div className="flex-1 overflow-hidden h-full flex items-center">
          <div className="animate-ticker items-center">
            {[...benchmarks, ...benchmarks].map((b, idx) => {
              const isGood = b.isVolatility ? b.change <= 0 : b.change >= 0;
              return (
                <div
                  key={`${b.id}-${idx}`}
                  className="flex items-center gap-2 px-4 border-r border-slate-200/80 dark:border-slate-800/80 text-[11px] whitespace-nowrap"
                >
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{b.name}</span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {b.value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span
                    className={`font-mono-num font-medium ${
                      isGood ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {b.change >= 0 ? '▲' : '▼'} {Math.abs(b.change).toFixed(2)} ({formatSignedPct(b.changePct)})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
