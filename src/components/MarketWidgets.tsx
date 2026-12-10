import React, { useId } from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';
import { CitationSource, Verdict } from '../types';

function isSafeHttpUrl(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getScoreColor(score: number): string {
  const safeScore = Number.isFinite(score) ? score : 0;
  if (safeScore >= 80) return '#10B981'; // Emerald
  if (safeScore >= 66) return '#6366F1'; // Electric Indigo
  if (safeScore >= 50) return '#F59E0B'; // Amber
  return '#EF4444'; // Coral
}

export function getVerdictStyle(verdict: Verdict): { text: string; bg: string; border: string } {
  switch (verdict) {
    case 'STRONG BUY':
      return {
        text: 'text-emerald-600 dark:text-emerald-400',
        bg: 'bg-emerald-500/10',
        border: 'border-emerald-500/25',
      };
    case 'ACCUMULATE':
      return {
        text: 'text-indigo-600 dark:text-indigo-400',
        bg: 'bg-indigo-500/10',
        border: 'border-indigo-500/25',
      };
    case 'WAIT / NEUTRAL':
      return {
        text: 'text-amber-600 dark:text-amber-400',
        bg: 'bg-amber-500/10',
        border: 'border-amber-500/25',
      };
    case 'AVOID / SELL':
      return {
        text: 'text-red-600 dark:text-red-400',
        bg: 'bg-red-500/10',
        border: 'border-red-500/25',
      };
  }
}

export const ScoreRing: React.FC<{
  score: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}> = ({ score, size = 52, strokeWidth = 4.5, label }) => {
  const radius = Math.max(1, (size - strokeWidth * 2) / 2);
  const circumference = 2 * Math.PI * radius;
  const safeScore = Number.isFinite(score) ? score : 0;
  const clamped = Math.max(0, Math.min(100, safeScore));
  const displayScore = Math.round(clamped);
  const offset = circumference - (clamped / 100) * circumference;
  const color = getScoreColor(clamped);

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-mono-num font-bold text-slate-900 dark:text-slate-100 ${
            size >= 88 ? 'text-2xl' : size >= 64 ? 'text-lg' : 'text-xs'
          }`}
        >
          {displayScore}
        </span>
        {label && <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{label}</span>}
      </div>
    </div>
  );
};

export const MiniSparkline: React.FC<{
  values: number[];
  positive: boolean;
  width?: number;
  height?: number;
}> = ({ values, positive, width = 88, height = 28 }) => {
  const finiteValues = Array.isArray(values) ? values.filter(Number.isFinite) : [];
  if (finiteValues.length < 2) return null;
  const min = Math.min(...finiteValues);
  const max = Math.max(...finiteValues);
  const isFlat = max === min;
  const range = max - min;
  const pad = 2;

  const points = finiteValues
    .map((v, i) => {
      const x = pad + (i / (finiteValues.length - 1)) * (width - pad * 2);
      const y = isFlat ? height / 2 : height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const stroke = positive ? '#10B981' : '#EF4444';

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible shrink-0">
      <polyline fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" points={points} />
    </svg>
  );
};

export const MMIGauge: React.FC<{ value: number }> = ({ value }) => {
  const gradId = useId();
  const safeValue = Number.isFinite(value) ? value : 50;
  const clamped = Math.max(0, Math.min(100, safeValue));
  let zone = 'Neutral';
  let zoneColor = 'text-amber-500';
  if (clamped < 25) {
    zone = 'Extreme Fear';
    zoneColor = 'text-emerald-500';
  } else if (clamped < 45) {
    zone = 'Fear';
    zoneColor = 'text-emerald-400';
  } else if (clamped < 60) {
    zone = 'Neutral';
    zoneColor = 'text-amber-500';
  } else if (clamped < 78) {
    zone = 'Greed';
    zoneColor = 'text-orange-500';
  } else {
    zone = 'Extreme Greed';
    zoneColor = 'text-red-500';
  }

  // Needle angle from -90 deg (0) to +90 deg (100)
  const angleDeg = -90 + (clamped / 100) * 180;
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = 100;
  const cy = 92;
  const needleLen = 62;
  const nx = cx + needleLen * Math.cos(rad);
  const ny = cy + needleLen * Math.sin(rad);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 112" className="w-full max-w-[210px] h-auto">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="35%" stopColor="#84CC16" />
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="80%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
        </defs>
        {/* Background track */}
        <path
          d="M 22 92 A 78 78 0 0 1 178 92"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          className="text-slate-200 dark:text-slate-800"
        />
        {/* Colored arc */}
        <path
          d="M 22 92 A 78 78 0 0 1 178 92"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="12"
          strokeLinecap="round"
        />
        {/* Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-slate-900 dark:text-white transition-all duration-500"
        />
        <circle cx={cx} cy={cy} r="5" className="fill-indigo-500" />
        <text x="16" y="109" className="fill-slate-400 text-[9px] font-medium">Fear</text>
        <text x="152" y="109" className="fill-slate-400 text-[9px] font-medium">Greed</text>
      </svg>
      <div className="-mt-3 text-center">
        <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">{clamped.toFixed(1)}</div>
        <div className={`text-xs font-semibold ${zoneColor}`}>{zone}</div>
      </div>
    </div>
  );
};

export const BuyerSellerMeter: React.FC<{ buyerPct: number; compact?: boolean }> = ({ buyerPct, compact = false }) => {
  const safeBuyerPct = Number.isFinite(buyerPct) ? buyerPct : 50;
  const b = Math.max(0, Math.min(100, Math.round(safeBuyerPct)));
  const s = 100 - b;
  return (
    <div className="w-full">
      <div className={`flex items-center justify-between ${compact ? 'text-[11px]' : 'text-xs'} font-medium mb-1.5`}>
        <span className="text-emerald-600 dark:text-emerald-400 font-mono-num">Buyers {b}%</span>
        <span className="text-red-600 dark:text-red-400 font-mono-num">Sellers {s}%</span>
      </div>
      <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
        <div
          className="bg-emerald-500 transition-all duration-500"
          style={{ width: `${b}%` }}
        />
        <div
          className="bg-red-500 transition-all duration-500"
          style={{ width: `${s}%` }}
        />
      </div>
    </div>
  );
};

export const CitationLinks: React.FC<{ sources: CitationSource[]; label?: string }> = ({
  sources,
  label = 'Grounded Sources',
}) => {
  const safeSources = Array.isArray(sources)
    ? sources.filter((src) => Boolean(src) && isSafeHttpUrl(src.uri))
    : [];
  if (safeSources.length === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {safeSources.map((src, i) => {
          const safeHref = new URL(src.uri.trim()).href;
          return (
            <a
              key={`${safeHref}-${i}`}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors max-w-[220px]"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{src.title || safeHref}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
};

export const SebiDisclaimer: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-start gap-2 text-slate-500 dark:text-slate-400 ${
      compact
        ? 'text-[11px] leading-relaxed pt-2.5 mt-3 border-t border-slate-200/70 dark:border-slate-800/80'
        : 'text-xs leading-relaxed py-4 px-4 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white/60 dark:bg-[#111827]/60 mt-6'
    }`}
  >
    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
    <p>
      <strong className="font-semibold text-slate-700 dark:text-slate-300">SEBI Educational Research Notice:</strong>{' '}
      BharatQuant AI provides probability-based quantitative confluence scores, technical calculations, and paper trading simulations strictly for educational and research purposes. We are not a SEBI-registered investment advisor and never guarantee profits. Consult a SEBI-registered financial advisor before investing real capital in NSE/BSE equities.
    </p>
  </div>
);
