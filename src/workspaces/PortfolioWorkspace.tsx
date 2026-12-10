import React, { useMemo, useState } from 'react';
import {
  Bell,
  Briefcase,
  Calculator,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateIndianTradeCharges,
  formatINR,
  formatSignedPct,
} from '../engine/quantMath';
import { MiniSparkline, SebiDisclaimer, getVerdictStyle } from '../components/MarketWidgets';
import { CustomAlert } from '../types';

type PortfolioSubTab = 'paper' | 'calculator' | 'watchlist' | 'alerts';

export const PortfolioWorkspace: React.FC = () => {
  const {
    stocks,
    stockMap,
    profile,
    paperCash,
    startingCash,
    setCustomVirtualCash,
    positions,
    closedTrades,
    squareOffPosition,
    togglePositionAutoTrigger,
    watchlist,
    toggleWatchlist,
    alerts,
    addAlert,
    deleteAlert,
    openAnalyzer,
    openPaperOrderModal,
  } = useApp();

  const [subTab, setSubTab] = useState<PortfolioSubTab>('paper');
  const [cashEditOpen, setCashEditOpen] = useState(false);
  const [customCashInput, setCustomCashInput] = useState(startingCash);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [closeNote, setCloseNote] = useState('');

  // Indian Position Size & Statutory Tax Calculator State
  const [calcCapital, setCalcCapital] = useState(profile.capital);
  const [calcRiskPct, setCalcRiskPct] = useState<number>(profile.riskPct);
  const [calcEntry, setCalcEntry] = useState(1315);
  const [calcSL, setCalcSL] = useState(1275);
  const [calcTarget, setCalcTarget] = useState(1415);
  const [calcType, setCalcType] = useState<'Delivery' | 'Intraday'>('Delivery');

  // Inline Alert Creator State
  const [alertSym, setAlertSym] = useState('SBIN');
  const [alertType, setAlertType] = useState<CustomAlert['type']>('PRICE_ABOVE');
  const [alertThreshold, setAlertThreshold] = useState(865);

  // Portfolio live valuation metrics
  const metrics = useMemo(() => {
    let invested = 0;
    let currentHoldingsValue = 0;
    positions.forEach((p) => {
      const ltp = stockMap[p.symbol]?.price ?? p.entryPrice;
      invested += p.qty * p.entryPrice;
      currentHoldingsValue += p.qty * ltp;
    });
    const unrealizedPnl = currentHoldingsValue - invested;
    const unrealizedPct = invested > 0 ? (unrealizedPnl / invested) * 100 : 0;
    const realizedPnl = closedTrades.reduce((s, t) => s + t.netPnl, 0);
    const totalValue = paperCash + currentHoldingsValue;
    const wins = closedTrades.filter((t) => t.netPnl > 0).length;
    const winRate = closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;
    return { invested, currentHoldingsValue, unrealizedPnl, unrealizedPct, realizedPnl, totalValue, winRate };
  }, [positions, closedTrades, paperCash, stockMap]);

  // Calculator math
  const calcOut = useMemo(() => {
    const riskPerShare = Math.max(0.05, calcEntry - calcSL);
    const maxRiskRs = (calcCapital * calcRiskPct) / 100;
    const qtyByRisk = Math.floor(maxRiskRs / riskPerShare);
    const qtyByCap = Math.floor(calcCapital / Math.max(1, calcEntry));
    const qty = Math.max(0, Math.min(qtyByRisk, qtyByCap));
    const capitalRequired = qty * calcEntry;
    const rewardPerShare = Math.max(0, calcTarget - calcEntry);
    const rr = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;
    const charges = calculateIndianTradeCharges({
      qty,
      buyPrice: calcEntry,
      sellPrice: calcTarget,
      tradeType: calcType,
      stopLossPrice: calcSL,
    });
    return { qty, capitalRequired, maxRiskRs, rr, charges };
  }, [calcCapital, calcRiskPct, calcEntry, calcSL, calcTarget, calcType]);

  const watchedStocks = useMemo(
    () => watchlist.map((sym) => stockMap[sym]).filter(Boolean),
    [watchlist, stockMap]
  );

  return (
    <div className="space-y-5">
      {/* Header & 4 Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Paper Portfolio, Tax Calc &amp; Watchlist
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Zero-risk virtual ₹ simulator with live ticks, Indian statutory charges calculator, watchlist &amp; alerts.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'paper' as const, label: 'Paper Portfolio', icon: Briefcase },
              { id: 'calculator' as const, label: 'Risk & Tax Calc', icon: Calculator },
              { id: 'watchlist' as const, label: `Watchlist (${watchlist.length})`, icon: Star },
              { id: 'alerts' as const, label: `Alerts (${alerts.length})`, icon: Bell },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  subTab === t.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: PAPER PORTFOLIO */}
      {subTab === 'paper' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-[11px] text-slate-500">Total Portfolio Value</div>
              <div className="font-mono-num text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                {formatINR(metrics.totalValue, 0)}
              </div>
              <button
                type="button"
                onClick={() => setCashEditOpen((v) => !v)}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mt-1"
              >
                Customize Cash
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-[11px] text-slate-500">Available Virtual Cash</div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-1">
                {formatINR(paperCash, 0)}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num mt-1">
                Invested: {formatINR(metrics.invested, 0)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-[11px] text-slate-500">Live Unrealized P&amp;L</div>
              <div
                className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
                  metrics.unrealizedPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {metrics.unrealizedPnl >= 0 ? '+' : ''}
                {formatINR(metrics.unrealizedPnl)}
              </div>
              <div
                className={`text-[11px] font-mono-num font-semibold mt-1 ${
                  metrics.unrealizedPct >= 0 ? 'text-emerald-500' : 'text-red-500'
                }`}
              >
                {formatSignedPct(metrics.unrealizedPct)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-[11px] text-slate-500">Realized Net P&amp;L</div>
              <div
                className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
                  metrics.realizedPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {metrics.realizedPnl >= 0 ? '+' : ''}
                {formatINR(metrics.realizedPnl)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">After Indian taxes/STT</div>
            </div>

            <div className="col-span-2 lg:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-[11px] text-slate-500">Strategy Win Rate</div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                {metrics.winRate.toFixed(0)}%
              </div>
              <div className="text-[11px] text-slate-400 mt-1">{closedTrades.length} closed trades</div>
            </div>
          </div>

          {cashEditOpen && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/8 p-4 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Set Fresh Virtual Starting Capital (₹)
                </label>
                <input
                  type="number"
                  min={5000}
                  max={10000000}
                  step={10000}
                  value={customCashInput}
                  onChange={(e) => setCustomCashInput(Number(e.target.value) || 100000)}
                  className="h-9 px-3 rounded-lg font-mono-num text-xs bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomVirtualCash(customCashInput);
                  setCashEditOpen(false);
                }}
                className="h-9 px-4 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500"
              >
                Apply &amp; Reset Ledger
              </button>
              <button
                type="button"
                onClick={() => setCashEditOpen(false)}
                className="h-9 px-3 rounded-lg text-xs text-slate-500"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Open Positions */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Open Positions ({positions.length})
              </h2>
              <span className="text-[11px] text-slate-500">Live P&amp;L updates every tick</span>
            </div>

            {positions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No active paper positions. Analyze any NSE stock and tap <strong>Simulate This Setup</strong> to test risk-free.
              </div>
            ) : (
              <div className="space-y-3">
                {positions.map((pos) => {
                  const ltp = stockMap[pos.symbol]?.price ?? pos.entryPrice;
                  const pnl = (ltp - pos.entryPrice) * pos.qty;
                  const pnlPct = ((ltp - pos.entryPrice) / pos.entryPrice) * 100;
                  const isClosing = closingId === pos.id;

                  return (
                    <div
                      key={pos.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#090D16] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <button
                            type="button"
                            onClick={() => openAnalyzer(pos.symbol)}
                            className="font-bold text-sm text-slate-900 dark:text-white hover:text-indigo-500"
                          >
                            {pos.symbol}
                          </button>
                          <span className="text-xs text-slate-500 ml-2">
                            {pos.qty} qty · {pos.tradeType} · Avg {formatINR(pos.entryPrice)}
                          </span>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs text-slate-500">LTP {formatINR(ltp)}</div>
                          <div className={`text-sm font-bold ${pnl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                            {pnl >= 0 ? '+' : ''}
                            {formatINR(pnl)} ({formatSignedPct(pnlPct)})
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80 text-xs">
                        <div className="flex flex-wrap items-center gap-3 font-mono-num">
                          <span className="text-red-500">SL: {formatINR(pos.stopLoss)}</span>
                          <span className="text-emerald-500">Target: {formatINR(pos.target)}</span>
                          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 font-sans cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pos.autoTrigger}
                              onChange={() => togglePositionAutoTrigger(pos.id)}
                              className="rounded text-indigo-600"
                            />
                            Auto SL/Target
                          </label>
                        </div>

                        {!isClosing ? (
                          <button
                            type="button"
                            onClick={() => {
                              setClosingId(pos.id);
                              setCloseNote('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                          >
                            Square Off (Exit)
                          </button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto mt-1">
                            <input
                              type="text"
                              value={closeNote}
                              onChange={(e) => setCloseNote(e.target.value)}
                              placeholder="Optional journal lesson..."
                              className="h-8 px-2.5 rounded-lg text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                squareOffPosition(pos.id, closeNote.trim() || 'Squared off manually from portfolio.');
                                setClosingId(null);
                              }}
                              className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold"
                            >
                              Confirm Exit
                            </button>
                            <button
                              type="button"
                              onClick={() => setClosingId(null)}
                              className="h-8 px-2 text-xs text-slate-500"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Closed Trade Journal */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Closed Trade Journal ({closedTrades.length})
            </h2>
            {closedTrades.length === 0 ? (
              <p className="text-xs text-slate-500">Closed trades will appear here with net P&amp;L and lessons.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {closedTrades.map((t) => (
                  <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{t.symbol}</span>
                        <span className="text-[11px] text-slate-500">
                          {t.qty} qty · {formatINR(t.entryPrice)} → {formatINR(t.exitPrice)} · {t.exitReason}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.note}</div>
                    </div>
                    <div className="text-left sm:text-right font-mono-num shrink-0">
                      <div className={`text-xs font-bold ${t.netPnl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                        Net {t.netPnl >= 0 ? '+' : ''}
                        {formatINR(t.netPnl)} ({formatSignedPct(t.pnlPct)})
                      </div>
                      <div className="text-[10px] text-slate-400">Charges: {formatINR(t.charges)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: INDIAN POSITION SIZE & STATUTORY CHARGES CALCULATOR */}
      {subTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Trade &amp; Risk Inputs</h2>

            <div className="grid grid-cols-2 gap-2">
              {(['Delivery', 'Intraday'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCalcType(t)}
                  className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${
                    calcType === t
                      ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  Equity {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Capital (₹)</label>
                <input
                  type="number"
                  value={calcCapital}
                  onChange={(e) => setCalcCapital(Math.max(1000, Number(e.target.value) || 0))}
                  className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Max Risk (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={10}
                  value={calcRiskPct}
                  onChange={(e) => setCalcRiskPct(Math.max(0.25, Math.min(10, Number(e.target.value) || 1)))}
                  className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Entry Price (₹)</label>
                <input
                  type="number"
                  step="0.5"
                  value={calcEntry}
                  onChange={(e) => setCalcEntry(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-red-500 mb-1">Stop-Loss (₹)</label>
                <input
                  type="number"
                  step="0.5"
                  value={calcSL}
                  onChange={(e) => setCalcSL(Math.max(0.5, Number(e.target.value) || 0.5))}
                  className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-red-500/30 text-slate-900 dark:text-white"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-emerald-500 mb-1">Target Price (₹)</label>
                <input
                  type="number"
                  step="0.5"
                  value={calcTarget}
                  onChange={(e) => setCalcTarget(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-emerald-500/30 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Position Sizing &amp; Indian Statutory Charges Breakdown
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25">
                <div className="text-[11px] text-indigo-600 dark:text-indigo-400">Exact Qty</div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">{calcOut.qty}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Capital Req.</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">{formatINR(calcOut.capitalRequired, 0)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Risk : Reward</div>
                <div className="text-sm font-bold text-indigo-500 mt-1">1 : {calcOut.rr.toFixed(2)}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                <div className="text-[11px] text-amber-600 dark:text-amber-400">Breakeven Pts</div>
                <div className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-1">
                  +₹{calcOut.charges.breakevenPoints.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Statutory Tax Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {[
                { label: `Discount Brokerage (${calcType === 'Delivery' ? '₹0 CNC' : '₹20/order or 0.03%'})`, val: calcOut.charges.brokerage },
                { label: `STT (${calcType === 'Delivery' ? '0.1% Buy & Sell, rounded ₹' : '0.025% Sell Side, rounded ₹'})`, val: calcOut.charges.stt },
                { label: 'NSE Exchange Transaction Charge (0.00307%)', val: calcOut.charges.exchangeTxnCharge },
                { label: 'SEBI Turnover Fee (₹10 / Cr)', val: calcOut.charges.sebiCharges },
                { label: `Stamp Duty (${calcType === 'Delivery' ? '0.015% Buy, rounded ₹' : '0.003% Buy, rounded ₹'})`, val: calcOut.charges.stampDuty },
                { label: 'GST (18% on Brokerage + SEBI + NSE Fees)', val: calcOut.charges.gst },
                ...(calcType === 'Delivery'
                  ? [{ label: 'DP Charges (Sell-side CDSL/NSDL incl. GST)', val: calcOut.charges.dpCharges ?? 0 }]
                  : []),
              ].map((row) => (
                <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-white">{formatINR(row.val)}</span>
                </div>
              ))}
              <div className="px-3.5 py-2.5 flex items-center justify-between bg-slate-50 dark:bg-[#090D16] font-bold">
                <span className="text-slate-800 dark:text-slate-200">Total Taxes &amp; Charges</span>
                <span className="font-mono-num text-amber-600 dark:text-amber-400">{formatINR(calcOut.charges.totalCharges)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono-num">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Net Profit After All Taxes</div>
                <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatINR(calcOut.charges.netProfitAfterTax)}
                </div>
                <div className="text-[10px] text-slate-500">Gross: {formatINR(calcOut.charges.grossProfit)}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25">
                <div className="text-[11px] text-red-700 dark:text-red-400">Max Loss at SL (incl. Charges)</div>
                <div className="text-lg font-extrabold text-red-600 dark:text-red-400 mt-0.5">
                  -{formatINR(calcOut.charges.maxLossWithCharges)}
                </div>
                <div className="text-[10px] text-slate-500">Target Max Risk Budget: {formatINR(calcOut.maxRiskRs, 0)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WATCHLIST */}
      {subTab === 'watchlist' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          {watchedStocks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Your NSE Watchlist is empty. Star any stock in Pulse, Scanner, or Analyzer to monitor it live here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {watchedStocks.map((s) => {
                const vs = getVerdictStyle(s.analysis.verdict);
                return (
                  <div key={s.seed.symbol} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{s.seed.symbol}</span>
                        <span className={`text-[11px] font-bold ${vs.text}`}>
                          AI {s.analysis.score} · {s.analysis.verdict}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">{s.seed.name} · {s.seed.sector}</div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="hidden sm:block">
                        <MiniSparkline values={s.candles1D.slice(-16).map((c) => c.close)} positive={s.changePct >= 0} />
                      </div>
                      <div className="text-right font-mono-num">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{formatINR(s.price)}</div>
                        <div className={`text-xs font-semibold ${s.changePct >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                          {formatSignedPct(s.changePct)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openAnalyzer(s.seed.symbol)}
                          className="h-9 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                        >
                          Analyze
                        </button>
                        <button
                          type="button"
                          onClick={() => openPaperOrderModal({ symbol: s.seed.symbol })}
                          className="h-9 px-3 rounded-lg border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 text-xs font-semibold"
                        >
                          Buy
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWatchlist(s.seed.symbol)}
                          aria-label="Remove from watchlist"
                          className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PRICE & AI SCORE ALERTS */}
      {subTab === 'alerts' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addAlert(alertSym, alertType, alertThreshold);
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">NSE Stock</label>
              <select
                value={alertSym}
                onChange={(e) => {
                  const sym = e.target.value;
                  setAlertSym(sym);
                  const st = stockMap[sym];
                  if (st && alertType !== 'SCORE_ABOVE') {
                    setAlertThreshold(Number((st.price * 1.01).toFixed(1)));
                  }
                }}
                className="w-full h-10 px-3 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                {stocks.map((s) => (
                  <option key={s.seed.symbol} value={s.seed.symbol}>
                    {s.seed.symbol} ({formatINR(s.price, 0)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Rule Type</label>
              <select
                value={alertType}
                onChange={(e) => {
                  const next = e.target.value as CustomAlert['type'];
                  setAlertType(next);
                  const st = stockMap[alertSym];
                  if (next === 'SCORE_ABOVE') setAlertThreshold(85);
                  else if (st) setAlertThreshold(Number((st.price * (next === 'PRICE_BELOW' ? 0.99 : 1.01)).toFixed(1)));
                }}
                className="w-full h-10 px-3 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                <option value="PRICE_ABOVE">Price Crosses Above (₹)</option>
                <option value="PRICE_BELOW">Price Drops Below (₹)</option>
                <option value="SCORE_ABOVE">AI Score &gt;= Threshold</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {alertType === 'SCORE_ABOVE' ? 'AI Score' : 'Target Price (₹)'}
              </label>
              <input
                type="number"
                step={alertType === 'SCORE_ABOVE' ? 1 : 0.5}
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add Alert Rule
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No active alerts yet. Add a price or AI score trigger above.</div>
            ) : (
              alerts.map((al) => {
                const st = stockMap[al.symbol];
                return (
                  <div key={al.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{al.symbol}</span>
                        <span className={`text-[11px] font-semibold ${al.triggered ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {al.triggered ? 'Triggered' : 'Watching Live'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {al.type === 'PRICE_ABOVE' && `Crosses above ${formatINR(al.threshold)}`}
                        {al.type === 'PRICE_BELOW' && `Drops below ${formatINR(al.threshold)}`}
                        {al.type === 'SCORE_ABOVE' && `AI Confluence Score >= ${al.threshold}/100`}
                        {st && ` · Live: ${formatINR(st.price)} (AI ${st.analysis.score})`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteAlert(al.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <SebiDisclaimer />
    </div>
  );
};
