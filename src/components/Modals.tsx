import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Download,
  Moon,
  RotateCcw,
  Share,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateIndianTradeCharges, formatINR } from '../engine/quantMath';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CustomAlert, ExplanationMode, RiskLevel, TradingStyle } from '../types';

export const ProfileModal: React.FC = () => {
  const { showProfileModal, setShowProfileModal, profile, updateProfile } = useApp();
  const [capital, setCapital] = useState(profile.capital);
  const [style, setStyle] = useState<TradingStyle>(profile.style);
  const [riskPct, setRiskPct] = useState<RiskLevel>(profile.riskPct);
  const [language, setLanguage] = useState<ExplanationMode>(profile.language);

  useEffect(() => {
    if (showProfileModal) {
      setCapital(profile.capital);
      setStyle(profile.style);
      setRiskPct(profile.riskPct);
      setLanguage(profile.language);
    }
  }, [showProfileModal, profile]);

  if (!showProfileModal) return null;

  const presets = [15000, 50000, 100000, 500000, 2500000];
  const maxRiskRs = Math.round((capital * riskPct) / 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">My Capital & Risk Profile</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-scales position sizing, stop-loss risk, and AI setups across the app.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowProfileModal(false)}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Trading Capital */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Trading Capital (₹5,000 – ₹50,00,000)
            </label>
            <input
              type="number"
              min={5000}
              max={5000000}
              step={5000}
              value={capital}
              onChange={(e) => setCapital(Math.max(5000, Math.min(5000000, Number(e.target.value) || 5000)))}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm font-semibold bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {presets.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCapital(val)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono-num font-medium border transition-colors ${
                    capital === val
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-indigo-500/40'
                  }`}
                >
                  {formatINR(val, 0)}
                </button>
              ))}
            </div>
          </div>

          {/* Style */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Preferred Trading Horizon
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'Intraday', desc: 'Same-day NSE momentum' },
                  { id: 'Swing', desc: '3–15 Days capture' },
                  { id: 'Positional', desc: '1–6 Months trend' },
                  { id: 'Long-Term', desc: 'SIP & Compounders' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    style === s.id
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">{s.id}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Max Risk Per Trade */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Max Risk Per Trade (Max Loss: <span className="font-mono-num text-red-500">{formatINR(maxRiskRs, 0)}</span>)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { val: 1 as RiskLevel, label: '1%', sub: 'Conservative' },
                  { val: 2 as RiskLevel, label: '2%', sub: 'Balanced' },
                  { val: 3 as RiskLevel, label: '3%', sub: 'Aggressive' },
                ] as const
              ).map((r) => (
                <button
                  key={r.val}
                  type="button"
                  onClick={() => setRiskPct(r.val)}
                  className={`py-2 px-2 rounded-lg border text-center transition-colors ${
                    riskPct === r.val
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <div className="font-mono-num text-sm font-bold">{r.label}</div>
                  <div className="text-[11px]">{r.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Language Preference */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              AI Explanation Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'English' as ExplanationMode, label: 'Pro English' },
                  { id: 'Hinglish' as ExplanationMode, label: 'Simple Hinglish' },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLanguage(l.id)}
                  className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                    language === l.id
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowProfileModal(false)}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              updateProfile({ capital, style, riskPct, language });
              setShowProfileModal(false);
            }}
            className="px-5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC = () => {
  const {
    showSettingsModal,
    setShowSettingsModal,
    theme,
    toggleTheme,
    exportDataJson,
    importDataJson,
    resetDemoData,
    pushToast,
  } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!showSettingsModal) return null;

  const handleDownloadBackup = () => {
    const json = exportDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharatquant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Backup Exported', 'Downloaded your BharatQuant AI portfolio & settings (.json).', 'emerald');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importDataJson(String(reader.result || ''));
      if (!res.ok) setImportError(res.error || 'Import failed.');
      else setShowSettingsModal(false);
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Settings & Data Backup</h2>
          <button
            type="button"
            onClick={() => setShowSettingsModal(false)}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Theme */}
          <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Appearance Theme</div>
              <div className="text-[11px] text-slate-500">Obsidian Dark Mode or Crisp Light Mode</div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-500" />}
              {theme === 'dark' ? 'Switch Light' : 'Switch Dark'}
            </button>
          </div>

          {/* PWA Install */}
          {!isInstalled && (
            <div className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">Install BharatQuant AI PWA</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Launch offline from your Android, iOS, or Desktop home screen.
                  </div>
                </div>
                {isInstallable && (
                  <button
                    type="button"
                    onClick={install}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Install App
                  </button>
                )}
              </div>
              {isIOS && !isInstallable && (
                <div className="mt-2 pt-2 border-t border-indigo-500/15 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span>On iOS Safari: Tap <strong>Share</strong> then <strong>Add to Home Screen</strong>.</span>
                </div>
              )}
            </div>
          )}

          {/* Export / Import */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Zero-Cost Local Backup (.json)</div>
              <div className="text-[11px] text-slate-500">
                All paper trades, watchlist, alerts, and settings live privately in your browser.
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <label className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Import JSON
                <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            {importError && <div className="text-xs text-red-500">{importError}</div>}
          </div>

          {/* Reset Demo Data */}
          <div className="p-3 rounded-xl border border-red-500/20 bg-red-500/5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-red-600 dark:text-red-400">Reset Demo Data</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Restores ₹1,00,000 cash & default watchlist</div>
              </div>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-500/10"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    setConfirmReset(false);
                    setShowSettingsModal(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500"
                >
                  Confirm Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PaperOrderModal: React.FC = () => {
  const { paperOrderDraft, closePaperOrderModal, stockMap, paperCash, placePaperTrade } = useApp();
  const stock = paperOrderDraft ? stockMap[paperOrderDraft.symbol] : null;

  const [tradeType, setTradeType] = useState<'Delivery' | 'Intraday'>('Delivery');
  const [qty, setQty] = useState(1);
  const [entryPrice, setEntryPrice] = useState(0);
  const [stopLoss, setStopLoss] = useState(0);
  const [target, setTarget] = useState(0);
  const [autoTrigger, setAutoTrigger] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paperOrderDraft && stock) {
      setError(null);
      setTradeType(paperOrderDraft.tradeType ?? 'Delivery');
      const ePrice = paperOrderDraft.entryPrice ?? stock.price;
      const sl = paperOrderDraft.stopLoss ?? stock.analysis.setup.stopLoss;
      const tg = paperOrderDraft.target ?? stock.analysis.setup.target1;
      const defaultQty = Math.max(
        1,
        Math.min(
          paperOrderDraft.qty ?? stock.analysis.setup.suggestedQty ?? 1,
          Math.max(1, Math.floor(paperCash / ePrice))
        )
      );
      setEntryPrice(Number(ePrice.toFixed(2)));
      setStopLoss(Number(sl.toFixed(2)));
      setTarget(Number(tg.toFixed(2)));
      setQty(defaultQty);
      setAutoTrigger(true);
    }
  }, [paperOrderDraft, stock, paperCash]);

  if (!paperOrderDraft || !stock) return null;

  const orderValue = qty * entryPrice;
  const charges = calculateIndianTradeCharges({
    qty,
    buyPrice: entryPrice,
    sellPrice: target,
    tradeType,
    stopLossPrice: stopLoss,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = placePaperTrade({
      symbol: stock.seed.symbol,
      tradeType,
      qty,
      entryPrice,
      stopLoss,
      target,
      autoTrigger,
    });
    if (!res.ok) setError(res.error || 'Order rejected.');
    else closePaperOrderModal();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Paper Buy · {stock.seed.symbol}</h2>
              <span className="text-xs font-mono-num text-emerald-500 font-semibold">{formatINR(stock.price)}</span>
            </div>
            <p className="text-xs text-slate-500">Available Virtual Cash: <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">{formatINR(paperCash)}</span></p>
          </div>
          <button
            type="button"
            onClick={closePaperOrderModal}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Trade Type */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          {(['Delivery', 'Intraday'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTradeType(t)}
              className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${
                tradeType === t
                  ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              Equity {t} {t === 'Delivery' ? '(CNC)' : '(MIS)'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Quantity (Shares)</label>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Entry Price (₹)</label>
            <input
              type="number"
              step="0.05"
              value={entryPrice}
              onChange={(e) => setEntryPrice(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-red-500 mb-1">Stop-Loss (₹)</label>
            <input
              type="number"
              step="0.05"
              value={stopLoss}
              onChange={(e) => setStopLoss(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-red-500/30 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-emerald-500 mb-1">Target Price (₹)</label>
            <input
              type="number"
              step="0.05"
              value={target}
              onChange={(e) => setTarget(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-emerald-500/30 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-4 cursor-pointer">
          <input
            type="checkbox"
            checked={autoTrigger}
            onChange={(e) => setAutoTrigger(e.target.checked)}
            className="rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
          />
          Auto-exit when simulated price hits Stop-Loss or Target
        </label>

        {/* Order Summary */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs mb-4">
          <div className="flex justify-between">
            <span className="text-slate-500">Capital Required</span>
            <span className="font-mono-num font-bold text-slate-900 dark:text-white">{formatINR(orderValue)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Est. Statutory Charges (STT/GST/NSE)</span>
            <span className="font-mono-num text-slate-700 dark:text-slate-300">{formatINR(charges.totalCharges)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Max Risk at SL / Est. Net Profit at T1</span>
            <span className="font-mono-num">
              <span className="text-red-500">-{formatINR(charges.maxLossWithCharges, 0)}</span> /{' '}
              <span className="text-emerald-500">+{formatINR(Math.max(0, charges.netProfitAfterTax), 0)}</span>
            </span>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 text-xs mb-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-colors"
        >
          Confirm Virtual Paper Buy
        </button>
      </form>
    </div>
  );
};

export const AlertCreatorModal: React.FC = () => {
  const { alertModalSymbol, setAlertModalSymbol, stockMap, addAlert } = useApp();
  const stock = alertModalSymbol ? stockMap[alertModalSymbol] : null;
  const [type, setType] = useState<CustomAlert['type']>('PRICE_ABOVE');
  const [threshold, setThreshold] = useState(0);

  useEffect(() => {
    if (stock) {
      setType('PRICE_ABOVE');
      setThreshold(Number((stock.price * 1.015).toFixed(1)));
    }
  }, [stock]);

  if (!alertModalSymbol || !stock) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Set Alert · {stock.seed.symbol}</h2>
          </div>
          <button
            type="button"
            onClick={() => setAlertModalSymbol(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Live Price: <span className="font-mono-num font-semibold">{formatINR(stock.price)}</span> · AI Score:{' '}
          <span className="font-mono-num font-semibold">{stock.analysis.score}/100</span>
        </p>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Condition</label>
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as CustomAlert['type'];
                setType(next);
                if (next === 'SCORE_ABOVE') setThreshold(85);
                else if (next === 'PRICE_BELOW') setThreshold(Number((stock.price * 0.985).toFixed(1)));
                else setThreshold(Number((stock.price * 1.015).toFixed(1)));
              }}
              className="w-full h-10 px-3 rounded-lg text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            >
              <option value="PRICE_ABOVE">Price crosses above (₹)</option>
              <option value="PRICE_BELOW">Price drops below (₹)</option>
              <option value="SCORE_ABOVE">AI Confluence Score reaches (&gt;=)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {type === 'SCORE_ABOVE' ? 'Target AI Score (0–100)' : 'Trigger Price (₹)'}
            </label>
            <input
              type="number"
              step={type === 'SCORE_ABOVE' ? 1 : 0.5}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value) || 0)}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              addAlert(stock.seed.symbol, type, threshold);
              setAlertModalSymbol(null);
            }}
            className="w-full h-10 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            Create Alert
          </button>
        </div>
      </div>
    </div>
  );
};

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-24 right-3 z-50 flex flex-col gap-2 w-[310px] max-w-[calc(100vw-24px)] pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl"
        >
          <CheckCircle2
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              t.tone === 'emerald'
                ? 'text-emerald-500'
                : t.tone === 'coral'
                ? 'text-red-500'
                : t.tone === 'amber'
                ? 'text-amber-500'
                : 'text-indigo-500'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{t.message}</div>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
