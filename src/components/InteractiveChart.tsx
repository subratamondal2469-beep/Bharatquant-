import React, { useEffect, useId, useMemo, useState } from 'react';
import { Candle, TechnicalIndicators, Timeframe, TradeSetup } from '../types';
import { formatINR } from '../engine/quantMath';

interface InteractiveChartProps {
  candles: Candle[];
  indicators: TechnicalIndicators;
  setup: TradeSetup;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
}

const TIMEFRAMES: Timeframe[] = ['5m', '15m', '1H', '1D', '1W'];

export const InteractiveChart: React.FC<InteractiveChartProps> = ({
  candles,
  indicators,
  setup,
  timeframe,
  onTimeframeChange,
}) => {
  const uid = useId().replace(/:/g, '');
  const areaGradId = `bq-area-${uid}`;
  const plotClipId = `bq-plot-clip-${uid}`;

  const [chartType, setChartType] = useState<'candlestick' | 'area'>('candlestick');
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showEma200, setShowEma200] = useState(false);
  const [showSupertrend, setShowSupertrend] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [showSR, setShowSR] = useState(true);
  const [showTradeLines, setShowTradeLines] = useState(true);
  const [oscillator, setOscillator] = useState<'none' | 'rsi' | 'macd'>('rsi');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Display recent 65 candles for sharp readability on both mobile & desktop
  const visibleCount = 65;
  const startOffset = Math.max(0, candles.length - visibleCount);

  const visible = useMemo(() => {
    const slice = candles.slice(startOffset);
    return {
      candles: slice,
      ema20: indicators.ema20.slice(startOffset),
      ema50: indicators.ema50.slice(startOffset),
      ema200: indicators.ema200.slice(startOffset),
      supertrend: indicators.supertrend.slice(startOffset),
      supertrendDir: indicators.supertrendDir.slice(startOffset),
      rsi14: indicators.rsi14.slice(startOffset),
      macdLine: indicators.macdLine.slice(startOffset),
      signalLine: indicators.signalLine.slice(startOffset),
      macdHist: indicators.macdHist.slice(startOffset),
    };
  }, [candles, indicators, startOffset]);

  // Reset crosshair cleanly on timeframe switch or candle length change
  useEffect(() => {
    setHoverIdx(null);
  }, [timeframe, visible.candles.length]);

  const W = 820;
  const H = 310;
  const padTop = 18;
  const padBottom = 26;
  const padLeft = 10;
  const padRight = 66;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    if (visible.candles.length === 0) {
      return { minPrice: 0, maxPrice: 100, maxVol: 1 };
    }

    let candleMin = Infinity;
    let candleMax = -Infinity;
    let min = Infinity;
    let max = -Infinity;
    let mVol = 1;

    visible.candles.forEach((c, i) => {
      candleMin = Math.min(candleMin, c.low);
      candleMax = Math.max(candleMax, c.high);
      min = Math.min(min, c.low);
      max = Math.max(max, c.high);
      mVol = Math.max(mVol, c.volume);
      if (showEma20 && visible.ema20[i] !== null) {
        min = Math.min(min, visible.ema20[i]!);
        max = Math.max(max, visible.ema20[i]!);
      }
      if (showEma50 && visible.ema50[i] !== null) {
        min = Math.min(min, visible.ema50[i]!);
        max = Math.max(max, visible.ema50[i]!);
      }
      if (showEma200 && visible.ema200[i] !== null) {
        min = Math.min(min, visible.ema200[i]!);
        max = Math.max(max, visible.ema200[i]!);
      }
      if (showSupertrend && visible.supertrend[i] !== null) {
        min = Math.min(min, visible.supertrend[i]!);
        max = Math.max(max, visible.supertrend[i]!);
      }
    });

    // Only expand Y-axis for SL/Target/Entry when within ±15% of visible candles or on 1D/1W timeframes
    const isSwingTimeframe = timeframe === '1D' || timeframe === '1W';
    const isWithinReasonableRange = (level: number) =>
      Number.isFinite(level) &&
      level > 0 &&
      (isSwingTimeframe || (level >= candleMin * 0.85 && level <= candleMax * 1.15));

    if (showTradeLines && setup.action !== 'AVOID') {
      if (isWithinReasonableRange(setup.stopLoss)) {
        min = Math.min(min, setup.stopLoss);
        max = Math.max(max, setup.stopLoss);
      }
      if (isWithinReasonableRange(setup.target1)) {
        min = Math.min(min, setup.target1);
        max = Math.max(max, setup.target1);
      }
      if (isWithinReasonableRange(setup.entryLow)) {
        min = Math.min(min, setup.entryLow);
      }
      if (isWithinReasonableRange(setup.entryHigh)) {
        max = Math.max(max, setup.entryHigh);
      }
    }

    if (showSR) {
      if (Number.isFinite(indicators.support1) && indicators.support1 > 0) {
        min = Math.min(min, indicators.support1);
      }
      if (Number.isFinite(indicators.resistance1) && indicators.resistance1 > 0) {
        max = Math.max(max, indicators.resistance1);
      }
    }

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { minPrice: 0, maxPrice: 100, maxVol: mVol };
    }

    const pad = (max - min) * 0.08 || 1;
    return { minPrice: min - pad, maxPrice: max + pad, maxVol: mVol };
  }, [
    visible,
    timeframe,
    showEma20,
    showEma50,
    showEma200,
    showSupertrend,
    showTradeLines,
    showSR,
    setup,
    indicators,
  ]);

  const candleCount = visible.candles.length;
  const xAt = (idx: number) =>
    candleCount > 0 ? padLeft + ((idx + 0.5) / candleCount) * plotW : padLeft;
  const yAt = (price: number) => padTop + ((maxPrice - price) / (maxPrice - minPrice || 1)) * plotH;
  const candleW = candleCount > 0 ? Math.max(3, (plotW / candleCount) * 0.62) : 6;

  const buildPath = (arr: (number | null)[]) => {
    let d = '';
    arr.forEach((v, i) => {
      if (v === null) return;
      const cmd = d === '' || arr[i - 1] === null ? 'M' : 'L';
      d += `${cmd}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)} `;
    });
    return d;
  };

  const areaLinePath =
    candleCount > 0
      ? visible.candles
          .map((c, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(c.close).toFixed(1)}`)
          .join(' ')
      : '';
  const areaFillPath =
    candleCount > 0
      ? `${areaLinePath} L${xAt(candleCount - 1).toFixed(1)},${(padTop + plotH).toFixed(1)} L${xAt(0).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';

  const safeHoverIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < candleCount ? hoverIdx : null;
  const activeIdx = safeHoverIdx !== null ? safeHoverIdx : Math.max(0, candleCount - 1);
  const activeCandle = candleCount > 0 ? visible.candles[activeIdx] : undefined;
  const activeRsi = candleCount > 0 ? visible.rsi14[activeIdx] ?? null : null;
  const activeMacd = candleCount > 0 ? visible.macdLine[activeIdx] ?? null : null;
  const activeSig = candleCount > 0 ? visible.signalLine[activeIdx] ?? null : null;
  const activeHist = candleCount > 0 ? visible.macdHist[activeIdx] ?? null : null;

  const handlePointer = (clientX: number, rect: DOMRect) => {
    if (candleCount === 0 || rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * W;
    const raw = Math.floor(((relX - padLeft) / plotW) * candleCount);
    setHoverIdx(Math.max(0, Math.min(candleCount - 1, raw)));
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxPrice - t * (maxPrice - minPrice));

  // Oscillator sub-chart geometry
  const oscH = 88;
  const oscMaxMacd = useMemo(() => {
    let m = 0.5;
    visible.macdLine.forEach((v) => v !== null && (m = Math.max(m, Math.abs(v))));
    visible.signalLine.forEach((v) => v !== null && (m = Math.max(m, Math.abs(v))));
    visible.macdHist.forEach((v) => v !== null && (m = Math.max(m, Math.abs(v))));
    return m * 1.15;
  }, [visible]);

  const toggleBtn = (active: boolean, label: string, onClick: () => void, accentColor?: string) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
        active
          ? 'bg-indigo-500/12 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
          : 'bg-transparent border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
      }`}
    >
      {accentColor && (
        <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: accentColor }} />
      )}
      {label}
    </button>
  );

  // Trade overlay bounds helpers
  const targetInBounds = setup.target1 >= minPrice && setup.target1 <= maxPrice;
  const slInBounds = setup.stopLoss >= minPrice && setup.stopLoss <= maxPrice;
  const entryLowVal = Math.min(setup.entryLow, setup.entryHigh);
  const entryHighVal = Math.max(setup.entryLow, setup.entryHigh);
  const entryVisible = entryHighVal >= minPrice && entryLowVal <= maxPrice;
  const entryTopY = Math.max(padTop, yAt(entryHighVal));
  const entryBottomY = Math.min(padTop + plotH, yAt(entryLowVal));
  const entryBandH = Math.max(4, entryBottomY - entryTopY);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 sm:p-4">
      {/* Row 1: Timeframe + Chart Type + Oscillator */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16]">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                timeframe === tf
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16]">
            {(['candlestick', 'area'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setChartType(t)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  chartType === t
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16]">
            {(
              [
                { id: 'rsi', label: 'RSI (14)' },
                { id: 'macd', label: 'MACD' },
                { id: 'none', label: 'Hide Osc' },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setOscillator(o.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  oscillator === o.id
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Mathematical Overlay Toggles */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-2.5">
        {toggleBtn(showEma20, 'EMA 20', () => setShowEma20((v) => !v), '#38BDF8')}
        {toggleBtn(showEma50, 'EMA 50', () => setShowEma50((v) => !v), '#F59E0B')}
        {toggleBtn(showEma200, 'EMA 200', () => setShowEma200((v) => !v), '#A855F7')}
        {toggleBtn(showSupertrend, 'Supertrend', () => setShowSupertrend((v) => !v), '#10B981')}
        {toggleBtn(showVolume, 'Volume', () => setShowVolume((v) => !v))}
        {toggleBtn(showSR, 'Support / Res', () => setShowSR((v) => !v))}
        {toggleBtn(showTradeLines, 'AI Entry / SL / Target', () => setShowTradeLines((v) => !v), '#6366F1')}
      </div>

      {/* Interactive OHLCV Readout Strip */}
      {activeCandle && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-slate-600 dark:text-slate-400 pb-2">
          <span className="font-semibold text-slate-900 dark:text-slate-200">{activeCandle.time}</span>
          <span>O: {formatINR(activeCandle.open)}</span>
          <span>H: {formatINR(activeCandle.high)}</span>
          <span>L: {formatINR(activeCandle.low)}</span>
          <span
            className={
              activeCandle.close >= activeCandle.open
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-red-600 dark:text-red-400 font-semibold'
            }
          >
            C: {formatINR(activeCandle.close)}
          </span>
          <span>Vol: {(activeCandle.volume / 100000).toFixed(2)}L</span>
          {activeRsi !== null && <span>RSI: {activeRsi.toFixed(1)}</span>}
        </div>
      )}

      {/* Main SVG Price Chart */}
      {candleCount === 0 ? (
        <div className="flex items-center justify-center h-[220px] text-xs text-slate-400">
          No OHLCV candle data available for this timeframe.
        </div>
      ) : (
        <div className="relative w-full select-none touch-pan-y">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto block cursor-crosshair"
            onMouseMove={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchStart={(e) => {
              if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onTouchEnd={() => setHoverIdx(null)}
            onTouchCancel={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6366F1" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#6366F1" stopOpacity="0.01" />
              </linearGradient>
              <clipPath id={plotClipId}>
                <rect x={padLeft} y={padTop} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Horizontal Grid + Right Price Axis */}
            {yTicks.map((val, idx) => {
              const y = yAt(val);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={W - padRight}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray="3 4"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <text
                    x={W - padRight + 6}
                    y={y + 3.5}
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono-num"
                  >
                    ₹{val.toFixed(val >= 1000 ? 0 : 1)}
                  </text>
                </g>
              );
            })}

            {/* Clipped Plot Area */}
            <g clipPath={`url(#${plotClipId})`}>
              {/* Volume Bars */}
              {showVolume &&
                visible.candles.map((c, i) => {
                  const barH = (c.volume / maxVol) * (plotH * 0.22);
                  const isUp = c.close >= c.open;
                  return (
                    <rect
                      key={`vol-${i}`}
                      x={xAt(i) - candleW / 2}
                      y={padTop + plotH - barH}
                      width={candleW}
                      height={barH}
                      fill={isUp ? '#10B981' : '#EF4444'}
                      opacity={0.18}
                      rx={1}
                    />
                  );
                })}

              {/* AI Entry Zone Band */}
              {showTradeLines && setup.action !== 'AVOID' && entryVisible && (
                <g>
                  <rect
                    x={padLeft}
                    y={entryTopY}
                    width={plotW}
                    height={entryBandH}
                    fill="#6366F1"
                    opacity="0.11"
                  />
                  <line
                    x1={padLeft}
                    y1={entryTopY}
                    x2={W - padRight}
                    y2={entryTopY}
                    stroke="#6366F1"
                    strokeWidth="0.8"
                    strokeDasharray="2 3"
                    opacity="0.5"
                  />
                  <line
                    x1={padLeft}
                    y1={entryTopY + entryBandH}
                    x2={W - padRight}
                    y2={entryTopY + entryBandH}
                    stroke="#6366F1"
                    strokeWidth="0.8"
                    strokeDasharray="2 3"
                    opacity="0.5"
                  />
                  <text
                    x={W - padRight - 6}
                    y={Math.min(padTop + plotH - 4, Math.max(padTop + 10, entryTopY + entryBandH / 2 + 3))}
                    textAnchor="end"
                    fill="#6366F1"
                    className="text-[9.5px] font-mono-num font-semibold"
                  >
                    Entry {formatINR(entryLowVal, 0)}–{formatINR(entryHighVal, 0)}
                  </text>
                </g>
              )}

              {/* Auto Support & Resistance Lines */}
              {showSR && (
                <g>
                  <line
                    x1={padLeft}
                    y1={yAt(indicators.resistance1)}
                    x2={W - padRight}
                    y2={yAt(indicators.resistance1)}
                    stroke="#F59E0B"
                    strokeWidth="1"
                    strokeDasharray="5 4"
                    opacity="0.7"
                  />
                  <text
                    x={padLeft + 4}
                    y={Math.max(padTop + 11, yAt(indicators.resistance1) - 4)}
                    fill="#F59E0B"
                    className="text-[9.5px] font-mono-num font-medium"
                  >
                    R1 {formatINR(indicators.resistance1, 1)}
                  </text>
                  <line
                    x1={padLeft}
                    y1={yAt(indicators.support1)}
                    x2={W - padRight}
                    y2={yAt(indicators.support1)}
                    stroke="#06B6D4"
                    strokeWidth="1"
                    strokeDasharray="5 4"
                    opacity="0.7"
                  />
                  <text
                    x={padLeft + 4}
                    y={Math.min(padTop + plotH - 4, yAt(indicators.support1) - 4)}
                    fill="#06B6D4"
                    className="text-[9.5px] font-mono-num font-medium"
                  >
                    S1 {formatINR(indicators.support1, 1)}
                  </text>
                </g>
              )}

              {/* AI Target 1 & Stop-Loss Lines (or Edge Badges when out-of-range on intraday charts) */}
              {showTradeLines && setup.action !== 'AVOID' && (
                <g>
                  {targetInBounds ? (
                    <>
                      <line
                        x1={padLeft}
                        y1={yAt(setup.target1)}
                        x2={W - padRight}
                        y2={yAt(setup.target1)}
                        stroke="#10B981"
                        strokeWidth="1.2"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={W - padRight - 6}
                        y={Math.max(padTop + 11, yAt(setup.target1) - 4)}
                        textAnchor="end"
                        fill="#10B981"
                        className="text-[9.5px] font-mono-num font-semibold"
                      >
                        T1 {formatINR(setup.target1, 1)}
                      </text>
                    </>
                  ) : (
                    <g>
                      <rect
                        x={W - padRight - 102}
                        y={setup.target1 > maxPrice ? padTop + 3 : padTop + plotH - 18}
                        width={96}
                        height={15}
                        rx={4}
                        fill="#10B981"
                        opacity="0.16"
                      />
                      <text
                        x={W - padRight - 6}
                        y={setup.target1 > maxPrice ? padTop + 13.5 : padTop + plotH - 7.5}
                        textAnchor="end"
                        fill="#10B981"
                        className="text-[9px] font-mono-num font-semibold"
                      >
                        {setup.target1 > maxPrice ? '↑' : '↓'} T1 {formatINR(setup.target1, 1)}
                      </text>
                    </g>
                  )}

                  {slInBounds ? (
                    <>
                      <line
                        x1={padLeft}
                        y1={yAt(setup.stopLoss)}
                        x2={W - padRight}
                        y2={yAt(setup.stopLoss)}
                        stroke="#EF4444"
                        strokeWidth="1.2"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={W - padRight - 6}
                        y={Math.min(padTop + plotH - 4, yAt(setup.stopLoss) + 11)}
                        textAnchor="end"
                        fill="#EF4444"
                        className="text-[9.5px] font-mono-num font-semibold"
                      >
                        SL {formatINR(setup.stopLoss, 1)}
                      </text>
                    </>
                  ) : (
                    <g>
                      <rect
                        x={W - padRight - 102}
                        y={setup.stopLoss < minPrice ? padTop + plotH - 18 : padTop + 3}
                        width={96}
                        height={15}
                        rx={4}
                        fill="#EF4444"
                        opacity="0.16"
                      />
                      <text
                        x={W - padRight - 6}
                        y={setup.stopLoss < minPrice ? padTop + plotH - 7.5 : padTop + 13.5}
                        textAnchor="end"
                        fill="#EF4444"
                        className="text-[9px] font-mono-num font-semibold"
                      >
                        {setup.stopLoss < minPrice ? '↓' : '↑'} SL {formatINR(setup.stopLoss, 1)}
                      </text>
                    </g>
                  )}
                </g>
              )}

              {/* Area or Candlesticks */}
              {chartType === 'area' ? (
                <g>
                  <path d={areaFillPath} fill={`url(#${areaGradId})`} />
                  <path d={areaLinePath} fill="none" stroke="#6366F1" strokeWidth="2" />
                </g>
              ) : (
                visible.candles.map((c, i) => {
                  const x = xAt(i);
                  const isUp = c.close >= c.open;
                  const color = isUp ? '#10B981' : '#EF4444';
                  const top = yAt(Math.max(c.open, c.close));
                  const bottom = yAt(Math.min(c.open, c.close));
                  const bodyH = Math.max(1.5, bottom - top);
                  return (
                    <g key={`c-${i}`}>
                      <line x1={x} y1={yAt(c.high)} x2={x} y2={yAt(c.low)} stroke={color} strokeWidth="1.2" />
                      <rect
                        x={x - candleW / 2}
                        y={top}
                        width={candleW}
                        height={bodyH}
                        fill={color}
                        rx={0.8}
                      />
                    </g>
                  );
                })
              )}

              {/* Mathematical Moving Averages & Supertrend (broken cleanly on UP/DOWN flips) */}
              {showEma200 && <path d={buildPath(visible.ema200)} fill="none" stroke="#A855F7" strokeWidth="1.4" opacity="0.85" />}
              {showEma50 && <path d={buildPath(visible.ema50)} fill="none" stroke="#F59E0B" strokeWidth="1.5" opacity="0.9" />}
              {showEma20 && <path d={buildPath(visible.ema20)} fill="none" stroke="#38BDF8" strokeWidth="1.6" />}
              {showSupertrend &&
                visible.supertrend.map((val, i) => {
                  if (
                    val === null ||
                    i === 0 ||
                    visible.supertrend[i - 1] === null ||
                    visible.supertrendDir[i] !== visible.supertrendDir[i - 1]
                  ) {
                    return null;
                  }
                  const dir = visible.supertrendDir[i];
                  return (
                    <line
                      key={`st-${i}`}
                      x1={xAt(i - 1)}
                      y1={yAt(visible.supertrend[i - 1]!)}
                      x2={xAt(i)}
                      y2={yAt(val)}
                      stroke={dir === 'UP' ? '#10B981' : '#EF4444'}
                      strokeWidth="1.8"
                      strokeDasharray="2 1"
                    />
                  );
                })}

              {/* Crosshair on Hover/Touch */}
              {safeHoverIdx !== null && activeCandle && (
                <g>
                  <line
                    x1={xAt(safeHoverIdx)}
                    y1={padTop}
                    x2={xAt(safeHoverIdx)}
                    y2={padTop + plotH}
                    stroke="#6366F1"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={padLeft}
                    y1={yAt(activeCandle.close)}
                    x2={W - padRight}
                    y2={yAt(activeCandle.close)}
                    stroke="#6366F1"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle cx={xAt(safeHoverIdx)} cy={yAt(activeCandle.close)} r="3.5" fill="#6366F1" />
                </g>
              )}
            </g>

            {/* X-axis Time Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
              const ci = Math.min(candleCount - 1, Math.round(t * (candleCount - 1)));
              const c = visible.candles[ci];
              if (!c) return null;
              return (
                <text
                  key={`xt-${idx}`}
                  x={xAt(ci)}
                  y={H - 6}
                  textAnchor={idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle'}
                  className="fill-slate-400 text-[9.5px] font-mono-num"
                >
                  {c.time}
                </text>
              );
            })}
          </svg>

          {/* Oscillator Sub-Chart (RSI 14 or MACD) */}
          {oscillator !== 'none' && (
            <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mb-1">
                {oscillator === 'rsi' ? (
                  <>
                    <span>RSI (14) Oscillator</span>
                    <span className="font-semibold text-indigo-500">
                      {activeRsi !== null ? activeRsi.toFixed(2) : '—'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>MACD (12, 26, 9)</span>
                    <span>
                      MACD {activeMacd !== null ? activeMacd.toFixed(2) : '—'} · Sig{' '}
                      {activeSig !== null ? activeSig.toFixed(2) : '—'} · Hist{' '}
                      <span className={(activeHist ?? 0) >= 0 ? 'text-emerald-500' : 'text-red-500'}>
                        {activeHist !== null ? activeHist.toFixed(2) : '—'}
                      </span>
                    </span>
                  </>
                )}
              </div>

              <svg
                viewBox={`0 0 ${W} ${oscH}`}
                className="w-full h-auto block cursor-crosshair"
                onMouseMove={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
                onMouseLeave={() => setHoverIdx(null)}
                onTouchStart={(e) => {
                  if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
                }}
                onTouchMove={(e) => {
                  if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
                }}
                onTouchEnd={() => setHoverIdx(null)}
                onTouchCancel={() => setHoverIdx(null)}
              >
                {oscillator === 'rsi' ? (
                  <>
                    {/* Overbought 70 & Oversold 30 band */}
                    <rect
                      x={padLeft}
                      y={8 + ((100 - 70) / 100) * (oscH - 16)}
                      width={plotW}
                      height={((70 - 30) / 100) * (oscH - 16)}
                      fill="#6366F1"
                      opacity="0.06"
                    />
                    {[70, 50, 30].map((lvl) => {
                      const y = 8 + ((100 - lvl) / 100) * (oscH - 16);
                      return (
                        <g key={lvl}>
                          <line
                            x1={padLeft}
                            y1={y}
                            x2={W - padRight}
                            y2={y}
                            stroke={lvl === 70 ? '#EF4444' : lvl === 30 ? '#10B981' : '#64748B'}
                            strokeWidth="0.8"
                            strokeDasharray="3 3"
                            opacity="0.6"
                          />
                          <text x={W - padRight + 6} y={y + 3} className="fill-slate-400 text-[9.5px] font-mono-num">
                            {lvl}
                          </text>
                        </g>
                      );
                    })}
                    <path
                      d={visible.rsi14
                        .map((v, i) => {
                          if (v === null) return '';
                          const y = 8 + ((100 - v) / 100) * (oscH - 16);
                          return `${i === 0 || visible.rsi14[i - 1] === null ? 'M' : 'L'}${xAt(i).toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#6366F1"
                      strokeWidth="1.8"
                    />
                  </>
                ) : (
                  <>
                    <line
                      x1={padLeft}
                      y1={oscH / 2}
                      x2={W - padRight}
                      y2={oscH / 2}
                      stroke="#64748B"
                      strokeWidth="0.8"
                      strokeDasharray="3 3"
                    />
                    {visible.macdHist.map((h, i) => {
                      if (h === null) return null;
                      const barH = (Math.abs(h) / oscMaxMacd) * (oscH / 2 - 8);
                      const y = h >= 0 ? oscH / 2 - barH : oscH / 2;
                      return (
                        <rect
                          key={`mh-${i}`}
                          x={xAt(i) - candleW / 2}
                          y={y}
                          width={candleW}
                          height={Math.max(1, barH)}
                          fill={h >= 0 ? '#10B981' : '#EF4444'}
                          opacity="0.55"
                        />
                      );
                    })}
                    <path
                      d={visible.macdLine
                        .map((v, i) => {
                          if (v === null) return '';
                          const y = oscH / 2 - (v / oscMaxMacd) * (oscH / 2 - 8);
                          return `${i === 0 || visible.macdLine[i - 1] === null ? 'M' : 'L'}${xAt(i).toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.5"
                    />
                    <path
                      d={visible.signalLine
                        .map((v, i) => {
                          if (v === null) return '';
                          const y = oscH / 2 - (v / oscMaxMacd) * (oscH / 2 - 8);
                          return `${i === 0 || visible.signalLine[i - 1] === null ? 'M' : 'L'}${xAt(i).toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="1.4"
                    />
                  </>
                )}

                {/* Synced Oscillator Vertical Crosshair */}
                {safeHoverIdx !== null && (
                  <g>
                    <line
                      x1={xAt(safeHoverIdx)}
                      y1={4}
                      x2={xAt(safeHoverIdx)}
                      y2={oscH - 4}
                      stroke="#6366F1"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    {oscillator === 'rsi' && activeRsi !== null && (
                      <circle
                        cx={xAt(safeHoverIdx)}
                        cy={8 + ((100 - activeRsi) / 100) * (oscH - 16)}
                        r="3"
                        fill="#6366F1"
                      />
                    )}
                    {oscillator === 'macd' && activeMacd !== null && (
                      <circle
                        cx={xAt(safeHoverIdx)}
                        cy={oscH / 2 - (activeMacd / oscMaxMacd) * (oscH / 2 - 8)}
                        r="3"
                        fill="#38BDF8"
                      />
                    )}
                  </g>
                )}
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
