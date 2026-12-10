import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Download,
  Info,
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

const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

function useEscapeKey(active: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active]);
}

function clampCapital(val: number): number {
  if (!Number.isFinite(val)) return 50000;
  return Math.max(5000, Math.min(5000000, Math.round(val)));
}

export const ProfileModal: React.FC = () => {
  const { showProfileModal, setShowProfileModal, profile, updateProfile } = useApp();
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const [capitalInput, setCapitalInput] = useState(String(profile.capital));
  const [style, setStyle] = useState<TradingStyle>(profile.style);
  const [riskPct, setRiskPct] = useState<RiskLevel>(profile.riskPct);
  const [language, setLanguage] = useState<ExplanationMode>(profile.language);

  useEffect(() => {
    if (showProfileModal) {
      const p = profileRef.current;
      setCapitalInput(String(p.capital));
      setStyle(p.style);
      setRiskPct(p.riskPct);
      setLanguage(p.language);
    }
  }, [showProfileModal]);

  useEscapeKey(showProfileModal, () => setShowProfileModal(false));

  if (!showProfileModal) return null;

  const presets = [15000, 50000, 100000, 500000, 2500000];
  const parsedCapital = capitalInput.trim() === '' ? NaN : Number(capitalInput);
  const effectiveCapital = Number.isFinite(parsedCapital) && parsedCapital > 0 ? clampCapital(parsedCapital) : 0;
  const maxRiskRs = Math.round((effectiveCapital * riskPct) / 100);

  const handleCapitalBlur = () => {
    const num = Number(capitalInput);
    const clamped = Number.isFinite(num) && capitalInput.trim() !== '' ? clampCapital(num) : profileRef.current.capital;
    setCapitalInput(String(clamped));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(capitalInput);
    const finalCapital =
      Number.isFinite(num) && capitalInput.trim() !== '' ? clampCapital(num) : clampCapital(profileRef.current.capital);
    updateProfile({ capital: finalCapital, style, riskPct, language });
    setShowProfileModal(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowProfileModal(false);
      }}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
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
            aria-label="Close profile modal"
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
              inputMode="numeric"
              min={5000}
              max={5000000}
              step={1000}
              value={capitalInput}
              onChange={(e) => setCapitalInput(e.target.value)}
              onBlur={handleCapitalBlur}
              placeholder="50000"
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm font-semibold bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {presets.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCapitalInput(String(val))}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono-num font-medium border transition-colors ${
                    effectiveCapital === val && capitalInput.trim() !== ''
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
            type="submit"
            className="px-5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            Save Profile
          </button>
        </div>
      </form>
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

  useEffect(() => {
    setConfirmReset(false);
    setImportError(null);
  }, [showSettingsModal]);

  useEscapeKey(showSettingsModal, () => setShowSettingsModal(false));

  if (!showSettingsModal) return null;

  const handleDownloadBackup = () => {
    const json = exportDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharatquant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushToast('Backup Exported', 'Downloaded your BharatQuant AI portfolio & settings (.json).', 'emerald');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setImportError('Backup file is too large (maximum 2 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setImportError('Could not read the selected file. Please try again.');
    };
    reader.onload = () => {
      const res = importDataJson(String(reader.result || ''));
      if (!res.ok) setImportError(res.error || 'Import failed.');
      else setShowSettingsModal(false);
    };
    reader.readAsText(file);
  };

  const showPwaCard = !isInstalled && (isInstallable || isIOS);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowSettingsModal(false);
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Settings & Data Backup</h2>
          <button
            type="button"
            onClick={() => setShowSettingsModal(false)}
            aria-label="Close settings modal"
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

          {/* PWA Install — only render when installable or on iOS Safari */}
          {showPwaCard && (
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

  const stockMapRef = useRef(stockMap);
  stockMapRef.current = stockMap;
  const paperCashRef = useRef(paperCash);
  paperCashRef.current = paperCash;

  const [tradeType, setTradeType] = useState<'Delivery' | 'Intraday'>('Delivery');
  const [qtyInput, setQtyInput] = useState('1');
  const [entryInput, setEntryInput] = useState('0');
  const [slInput, setSlInput] = useState('0');
  const [targetInput, setTargetInput] = useState('0');
  const [autoTrigger, setAutoTrigger] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Initialize form state ONLY when paperOrderDraft opens/changes — never reset on 2.5s live ticks
  useEffect(() => {
    if (!paperOrderDraft) return;
    const snapStock = stockMapRef.current[paperOrderDraft.symbol];
    if (!snapStock) return;

    const cashNow = paperCashRef.current;
    const ePrice = paperOrderDraft.entryPrice ?? snapStock.price;
    const sl = paperOrderDraft.stopLoss ?? snapStock.analysis.setup.stopLoss;
    const tg = paperOrderDraft.target ?? snapStock.analysis.setup.target1;
    const maxAffordable = ePrice > 0 ? Math.floor(cashNow / ePrice) : 0;
    const preferredQty = Math.max(1, Math.floor(paperOrderDraft.qty ?? snapStock.analysis.setup.suggestedQty ?? 1));
    const defaultQty = maxAffordable <= 0 ? 0 : Math.min(preferredQty, maxAffordable);

    setError(null);
    setTradeType(paperOrderDraft.tradeType ?? 'Delivery');
    setEntryInput(String(Number(ePrice.toFixed(2))));
    setSlInput(String(Number(sl.toFixed(2))));
    setTargetInput(String(Number(tg.toFixed(2))));
    setQtyInput(String(defaultQty));
    setAutoTrigger(true);
  }, [paperOrderDraft]);

  useEscapeKey(Boolean(paperOrderDraft && stock), closePaperOrderModal);

  if (!paperOrderDraft || !stock) return null;

  const rawQty = qtyInput.trim() === '' ? NaN : Number(qtyInput);
  const rawEntry = entryInput.trim() === '' ? NaN : Number(entryInput);
  const rawSl = slInput.trim() === '' ? 0 : Number(slInput);
  const rawTarget = targetInput.trim() === '' ? 0 : Number(targetInput);

  const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 0;
  const entryPrice = Number.isFinite(rawEntry) && rawEntry > 0 ? rawEntry : 0;
  const stopLoss = Number.isFinite(rawSl) && rawSl >= 0 ? rawSl : 0;
  const target = Number.isFinite(rawTarget) && rawTarget >= 0 ? rawTarget : 0;

  const orderValue = qty * entryPrice;
  const cannotAffordSingleShare = entryPrice > 0 && paperCash < entryPrice;
  const insufficientCash = cannotAffordSingleShare || (qty > 0 && orderValue > paperCash);
  const invalidQty = !Number.isFinite(rawQty) || Math.floor(rawQty) < 1;
  const invalidEntry = !Number.isFinite(rawEntry) || rawEntry <= 0;
  const invalidSlNumber = !Number.isFinite(rawSl) || rawSl < 0;
  const invalidTargetNumber = !Number.isFinite(rawTarget) || rawTarget < 0;
  const slAboveEntry = entryPrice > 0 && stopLoss > 0 && stopLoss >= entryPrice;
  const targetBelowEntry = entryPrice > 0 && target > 0 && target <= entryPrice;

  const inlineValidationError: string | null = cannotAffordSingleShare
    ? `Insufficient virtual cash to buy 1 share (${formatINR(entryPrice)} required, ${formatINR(paperCash)} available).`
    : insufficientCash
      ? `Insufficient virtual cash. Required ${formatINR(orderValue)}, available ${formatINR(paperCash)}.`
      : slAboveEntry
        ? 'Stop-Loss must be lower than Entry Price for a Buy trade.'
        : targetBelowEntry
          ? 'Target Price must be higher than Entry Price for a Buy trade.'
          : invalidSlNumber
            ? 'Stop-Loss must be a valid non-negative price.'
            : invalidTargetNumber
              ? 'Target Price must be a valid non-negative price.'
              : null;

  const isSubmitDisabled = Boolean(
    inlineValidationError || invalidQty || invalidEntry
  );

  const charges = calculateIndianTradeCharges({
    qty,
    buyPrice: entryPrice,
    sellPrice: target > 0 ? target : entryPrice,
    tradeType,
    stopLossPrice: stopLoss > 0 && stopLoss < entryPrice ? stopLoss : undefined,
  });

  const handleQtyBlur = () => {
    if (qtyInput.trim() === '') {
      setQtyInput(entryPrice > 0 && paperCash >= entryPrice ? '1' : '0');
      return;
    }
    const n = Number(qtyInput);
    if (!Number.isFinite(n) || n < 0) {
      setQtyInput(entryPrice > 0 && paperCash >= entryPrice ? '1' : '0');
    } else {
      setQtyInput(String(Math.floor(n)));
    }
  };

  const handlePriceBlur = (
    raw: string,
    setter: React.Dispatch<React.SetStateAction<string>>,
    fallback: number,
    allowZero: boolean
  ) => {
    if (raw.trim() === '') {
      setter(allowZero ? '0' : String(Number(fallback.toFixed(2))));
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || (!allowZero && n <= 0)) {
      setter(allowZero ? '0' : String(Number(fallback.toFixed(2))));
    } else {
      setter(String(Number(n.toFixed(2))));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (inlineValidationError) {
      setError(inlineValidationError);
      return;
    }
    if (invalidEntry) {
      setError('Enter a valid positive Entry Price.');
      return;
    }
    if (invalidQty) {
      setError('Quantity must be at least 1 share.');
      return;
    }

    const res = placePaperTrade({
      symbol: stock.seed.symbol,
      tradeType,
      qty,
      entryPrice: Number(entryPrice.toFixed(2)),
      stopLoss: Number(stopLoss.toFixed(2)),
      target: Number(target.toFixed(2)),
      autoTrigger,
    });
    if (!res.ok) setError(res.error || 'Order rejected.');
    else closePaperOrderModal();
  };

  const displayError = error || inlineValidationError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) closePaperOrderModal();
      }}
    >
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
            <p className="text-xs text-slate-500">
              Available Virtual Cash:{' '}
              <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                {formatINR(paperCash)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={closePaperOrderModal}
            aria-label="Close paper order modal"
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
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Quantity (Shares)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={qtyInput}
              onChange={(e) => {
                setError(null);
                setQtyInput(e.target.value);
              }}
              onBlur={handleQtyBlur}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Entry Price (₹)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.05"
              min={0.05}
              value={entryInput}
              onChange={(e) => {
                setError(null);
                setEntryInput(e.target.value);
              }}
              onBlur={() => handlePriceBlur(entryInput, setEntryInput, stock.price, false)}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-red-500 mb-1">Stop-Loss (₹)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.05"
              min={0}
              value={slInput}
              onChange={(e) => {
                setError(null);
                setSlInput(e.target.value);
              }}
              onBlur={() => handlePriceBlur(slInput, setSlInput, 0, true)}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-red-500/30 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-emerald-500 mb-1">Target Price (₹)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.05"
              min={0}
              value={targetInput}
              onChange={(e) => {
                setError(null);
                setTargetInput(e.target.value);
              }}
              onBlur={() => handlePriceBlur(targetInput, setTargetInput, 0, true)}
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
            <span
              className={`font-mono-num font-bold ${
                insufficientCash ? 'text-red-500' : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatINR(orderValue)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Est. Statutory Charges (STT/GST/NSE)</span>
            <span className="font-mono-num text-slate-700 dark:text-slate-300">{formatINR(charges.totalCharges)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Max Risk at SL / Est. Net Profit at Target</span>
            <span className="font-mono-num">
              <span className="text-red-500">
                {stopLoss > 0 && stopLoss < entryPrice ? `-${formatINR(charges.maxLossWithCharges, 0)}` : '—'}
              </span>{' '}
              /{' '}
              {target > 0 ? (
                <span className={charges.netProfitAfterTax > 0 ? 'text-emerald-500' : 'text-red-500'}>
                  {charges.netProfitAfterTax > 0 ? '+' : ''}
                  {formatINR(charges.netProfitAfterTax, 0)}
                </span>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </span>
          </div>
        </div>

        {displayError && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 text-xs mb-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{displayError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors"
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

  const stockMapRef = useRef(stockMap);
  stockMapRef.current = stockMap;

  const [type, setType] = useState<CustomAlert['type']>('PRICE_ABOVE');
  const [thresholdInput, setThresholdInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Initialize ONLY when alertModalSymbol changes — never overwrite user input on live ticks
  useEffect(() => {
    if (!alertModalSymbol) return;
    const snapStock = stockMapRef.current[alertModalSymbol];
    if (!snapStock) return;
    setType('PRICE_ABOVE');
    setThresholdInput(String(Number((snapStock.price * 1.015).toFixed(1))));
    setError(null);
  }, [alertModalSymbol]);

  useEscapeKey(Boolean(alertModalSymbol && stock), () => setAlertModalSymbol(null));

  if (!alertModalSymbol || !stock) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = thresholdInput.trim() === '' ? NaN : Number(thresholdInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a valid positive threshold value.');
      return;
    }
    if (type === 'SCORE_ABOVE' && (parsed < 1 || parsed > 100)) {
      setError('Target AI Score must be between 1 and 100.');
      return;
    }
    setError(null);
    addAlert(stock.seed.symbol, type, parsed);
    setAlertModalSymbol(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) setAlertModalSymbol(null);
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Set Alert · {stock.seed.symbol}</h2>
          </div>
          <button
            type="button"
            onClick={() => setAlertModalSymbol(null)}
            aria-label="Close alert modal"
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
                setError(null);
                if (next === 'SCORE_ABOVE') setThresholdInput('85');
                else if (next === 'PRICE_BELOW') setThresholdInput(String(Number((stock.price * 0.985).toFixed(1))));
                else setThresholdInput(String(Number((stock.price * 1.015).toFixed(1))));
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
              {type === 'SCORE_ABOVE' ? 'Target AI Score (1–100)' : 'Trigger Price (₹)'}
            </label>
            <input
              type="number"
              inputMode={type === 'SCORE_ABOVE' ? 'numeric' : 'decimal'}
              min={type === 'SCORE_ABOVE' ? 1 : 0.05}
              max={type === 'SCORE_ABOVE' ? 100 : undefined}
              step={type === 'SCORE_ABOVE' ? 1 : 0.5}
              value={thresholdInput}
              onChange={(e) => {
                setError(null);
                setThresholdInput(e.target.value);
              }}
              className="w-full h-10 px-3 rounded-lg font-mono-num text-sm bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <button
            type="submit"
            className="w-full h-10 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            Create Alert
          </button>
        </div>
      </form>
    </div>
  );
};

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-24 right-3 z-50 flex flex-col gap-2 w-[310px] max-w-[calc(100vw-24px)] pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'emerald'
            ? CheckCircle2
            : t.tone === 'coral'
              ? AlertCircle
              : t.tone === 'amber'
                ? Bell
                : Info;
        const iconColor =
          t.tone === 'emerald'
            ? 'text-emerald-500'
            : t.tone === 'coral'
              ? 'text-red-500'
              : t.tone === 'amber'
                ? 'text-amber-500'
                : 'text-indigo-500';
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl"
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{t.message}</div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
