import {
  Candle,
  ConfluenceAnalysis,
  IndianChargesBreakdown,
  LiveGroundedStockOverlay,
  PillarItem,
  StockSeed,
  TechnicalIndicators,
  Timeframe,
  TradeSetup,
  TradingStyle,
  UserProfile,
  Verdict,
} from '../types';

// ---------- DEFENSIVE NUMBER & INDIAN FORMATTING UTILITIES (en-IN) ----------

function safeFinite(value: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
}

export function formatINR(value: number, decimals = 2): string {
  const num = safeFinite(value, 0);
  const rounded = Number(num.toFixed(decimals));
  const clean = Object.is(rounded, -0) ? 0 : rounded;
  const isNeg = clean < 0;
  const abs = Math.abs(clean);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);
  return `${isNeg ? '-' : ''}₹${formatted}`;
}

export function formatINRCompact(value: number): string {
  const num = safeFinite(value, 0);
  const isNeg = num < 0;
  const abs = Math.abs(num);
  let out = '';
  if (abs >= 1e7) {
    out = `₹${(abs / 1e7).toFixed(2)} Cr`;
  } else if (abs >= 1e5) {
    out = `₹${(abs / 1e5).toFixed(2)}L`;
  } else if (abs >= 1e3) {
    out = `₹${(abs / 1e3).toFixed(abs >= 1e4 ? 1 : 2)}K`;
  } else {
    out = `₹${abs.toFixed(0)}`;
  }
  return isNeg ? `-${out}` : out;
}

export function formatCr(crValue: number): string {
  const num = safeFinite(crValue, 0);
  const isNeg = num < 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: abs >= 1000 ? 0 : 1,
  }).format(abs);
  return `${isNeg ? '-' : ''}₹${formatted} Cr`;
}

export function formatSignedPct(pct: number): string {
  const num = safeFinite(pct, 0);
  const rounded = Number(num.toFixed(2));
  const clean = Object.is(rounded, -0) ? 0 : rounded;
  const sign = clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(2)}%`;
}

// ---------- DETERMINISTIC SEEDED PRNG & AUTHENTIC NSE IST OHLCV GENERATOR ----------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (fixed, no DST in India)
const NSE_OPEN_MIN = 9 * 60 + 15; // 09:15 IST (555)
const NSE_CLOSE_MIN = 15 * 60 + 30; // 15:30 IST (930)
const DAY_MS = 24 * 60 * 60 * 1000;

const TIMEFRAME_VOL_SCALE: Record<Timeframe, number> = {
  '5m': 0.22,
  '15m': 0.36,
  '1H': 0.58,
  '1D': 1.0,
  '1W': 1.85,
};

const TIMEFRAME_SEED_OFFSET: Record<Timeframe, number> = {
  '5m': 11,
  '15m': 23,
  '1H': 37,
  '1D': 0,
  '1W': 59,
};

function makeIstTimestamp(year: number, month: number, day: number, minutesFromMidnight: number): number {
  const hrs = Math.floor(minutesFromMidnight / 60);
  const mins = minutesFromMidnight % 60;
  return Date.UTC(year, month, day, hrs, mins, 0, 0) - IST_OFFSET_MS;
}

function stepToPreviousWeekdayIst(istDate: Date): Date {
  const d = new Date(istDate.getTime() - DAY_MS);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setTime(d.getTime() - DAY_MS);
  }
  return d;
}

function generateNseIstTimestamps(timeframe: Timeframe, count: number): number[] {
  const safeCount = Math.max(1, count);
  const nowIst = new Date(Date.now() + IST_OFFSET_MS);
  const result: number[] = new Array(safeCount);

  if (timeframe === '1D' || timeframe === '1W') {
    const cursor = new Date(
      Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 15, 30, 0, 0)
    );
    // Snap weekend to Friday
    while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) {
      cursor.setTime(cursor.getTime() - DAY_MS);
    }

    for (let i = safeCount - 1; i >= 0; i--) {
      result[i] = cursor.getTime() - IST_OFFSET_MS;
      if (timeframe === '1W') {
        cursor.setTime(cursor.getTime() - 7 * DAY_MS);
      } else {
        cursor.setTime(stepToPreviousWeekdayIst(cursor).getTime());
      }
    }
    return result;
  }

  // Intraday NSE sessions: strictly 09:15–15:30 IST, Monday–Friday
  const stepMin = timeframe === '5m' ? 5 : timeframe === '15m' ? 15 : 60;
  const lastSessionMin =
    NSE_OPEN_MIN + Math.floor((NSE_CLOSE_MIN - NSE_OPEN_MIN) / stepMin) * stepMin;

  let dayCursor = new Date(
    Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 0, 0, 0, 0)
  );
  let mins = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
  const dow = dayCursor.getUTCDay();

  if (dow === 0 || dow === 6) {
    dayCursor = stepToPreviousWeekdayIst(dayCursor);
    mins = lastSessionMin;
  } else if (mins < NSE_OPEN_MIN) {
    dayCursor = stepToPreviousWeekdayIst(dayCursor);
    mins = lastSessionMin;
  } else if (mins > lastSessionMin) {
    mins = lastSessionMin;
  } else {
    mins = NSE_OPEN_MIN + Math.floor((mins - NSE_OPEN_MIN) / stepMin) * stepMin;
  }

  for (let i = safeCount - 1; i >= 0; i--) {
    result[i] = makeIstTimestamp(
      dayCursor.getUTCFullYear(),
      dayCursor.getUTCMonth(),
      dayCursor.getUTCDate(),
      mins
    );
    mins -= stepMin;
    if (mins < NSE_OPEN_MIN) {
      dayCursor = stepToPreviousWeekdayIst(dayCursor);
      mins = lastSessionMin;
    }
  }

  return result;
}

export function generateOHLCVCandles(
  stock: StockSeed,
  timeframe: Timeframe = '1D',
  livePriceOverride?: number,
  count = 240
): Candle[] {
  const candleCount = Math.max(240, count);
  const rand = mulberry32(stock.trend.seed * 997 + TIMEFRAME_SEED_OFFSET[timeframe]);
  const volScale = TIMEFRAME_VOL_SCALE[timeframe];
  const targetClose = Math.max(1, safeFinite(livePriceOverride ?? stock.basePrice, stock.basePrice));
  const timestamps = generateNseIstTimestamps(timeframe, candleCount);

  // Build normalized price path forward, then anchor final close exactly to targetClose
  const rawCloses: number[] = [100];
  for (let i = 1; i < candleCount; i++) {
    const isRecent = i >= candleCount - 22;
    const bias = isRecent ? stock.trend.recentBias : stock.trend.drift;
    const shock = (rand() - 0.495) * 2 * stock.trend.volatility * volScale;
    const wave = Math.sin(i / 7.5 + stock.trend.seed) * stock.trend.volatility * 0.22 * volScale;
    const pctMove = bias * volScale + shock + wave;
    const next = Math.max(20, rawCloses[i - 1] * (1 + pctMove));
    rawCloses.push(next);
  }

  const scaleFactor = targetClose / rawCloses[rawCloses.length - 1];
  const baseVol = Math.round((stock.fundamentals.marketCapCr / 1000) * 18000 + 450000);
  const candles: Candle[] = [];

  for (let i = 0; i < candleCount; i++) {
    const ts = timestamps[i];
    const close = Number((rawCloses[i] * scaleFactor).toFixed(2));
    const prev = i === 0 ? close * (1 - stock.trend.drift * volScale) : candles[i - 1].close;
    const gap = (rand() - 0.5) * stock.trend.volatility * 0.35 * volScale;
    const open =
      i === candleCount - 1 && timeframe === '1D'
        ? Number((stock.prevClose * (1 + (rand() - 0.5) * 0.004)).toFixed(2))
        : Number((prev * (1 + gap)).toFixed(2));

    const bodyHigh = Math.max(open, close);
    const bodyLow = Math.min(open, close);
    const wickRange = Math.max(
      close * 0.003,
      Math.abs(close - open) * (0.4 + rand() * 0.9) + close * stock.trend.volatility * 0.38 * volScale
    );
    const high = Number((bodyHigh + wickRange * (0.35 + rand() * 0.65)).toFixed(2));
    const low = Number(Math.max(1, bodyLow - wickRange * (0.35 + rand() * 0.65)).toFixed(2));

    const surgeFactor =
      i >= candleCount - 2 ? stock.trend.volumeSurge * (0.94 + rand() * 0.14) : 0.72 + rand() * 0.58;
    const volume = Math.max(50000, Math.round(baseVol * surgeFactor * (timeframe === '1D' ? 1 : volScale)));

    const d = new Date(ts);
    const label =
      timeframe === '1D' || timeframe === '1W'
        ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' })
        : d.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Kolkata',
          });

    candles.push({
      time: label,
      timestamp: ts,
      open,
      high,
      low,
      close,
      volume,
    });
  }

  return candles;
}

// ---------- REAL MATHEMATICAL TECHNICAL INDICATORS ----------

export function computeEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length === 0 || period <= 0) return result;

  if (values.length < period) {
    const effPeriod = Math.min(period, Math.max(2, values.length));
    const k = 2 / (effPeriod + 1);
    let ema = values[0];
    for (let i = 0; i < values.length; i++) {
      ema = i === 0 ? values[i] : values[i] * k + ema * (1 - k);
      result[i] = i >= Math.min(15, values.length - 1) ? Number(ema.toFixed(2)) : null;
    }
    return result;
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  result[period - 1] = Number(ema.toFixed(2));

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = Number(ema.toFixed(2));
  }
  return result;
}

export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period || period <= 0) return result;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  const calcRsi = (g: number, l: number) => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    return 100 - 100 / (1 + g / l);
  };
  result[period] = Number(calcRsi(avgGain, avgLoss).toFixed(2));

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = Number(calcRsi(avgGain, avgLoss).toFixed(2));
  }
  return result;
}

export function computeMACD(closes: number[]): {
  macdLine: (number | null)[];
  signalLine: (number | null)[];
  macdHist: (number | null)[];
} {
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const macdLine: (number | null)[] = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? Number((ema12[i]! - ema26[i]!).toFixed(2)) : null
  );

  const validMacd: number[] = [];
  const validIndices: number[] = [];
  macdLine.forEach((val, idx) => {
    if (val !== null) {
      validMacd.push(val);
      validIndices.push(idx);
    }
  });

  const signalRaw = computeEMA(validMacd, 9);
  const signalLine: (number | null)[] = new Array(closes.length).fill(null);
  const macdHist: (number | null)[] = new Array(closes.length).fill(null);

  signalRaw.forEach((sig, i) => {
    const origIdx = validIndices[i];
    if (sig !== null && macdLine[origIdx] !== null) {
      signalLine[origIdx] = sig;
      macdHist[origIdx] = Number((macdLine[origIdx]! - sig).toFixed(2));
    }
  });

  return { macdLine, signalLine, macdHist };
}

export function computeATR(candles: Candle[], period = 14): (number | null)[] {
  const trs: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  });
  const atr: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period || period <= 0) return atr;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i];
  let curr = sum / period;
  atr[period - 1] = curr;
  for (let i = period; i < candles.length; i++) {
    curr = (curr * (period - 1) + trs[i]) / period;
    atr[i] = curr;
  }
  return atr;
}

export function computeSupertrend(
  candles: Candle[],
  period = 10,
  multiplier = 3
): { supertrend: (number | null)[]; direction: ('UP' | 'DOWN' | null)[] } {
  const atr = computeATR(candles, period);
  const supertrend: (number | null)[] = new Array(candles.length).fill(null);
  const direction: ('UP' | 'DOWN' | null)[] = new Array(candles.length).fill(null);

  if (candles.length < period) {
    return { supertrend, direction };
  }

  let finalUpper = 0;
  let finalLower = 0;
  let dir: 'UP' | 'DOWN' = 'UP';

  for (let i = period - 1; i < candles.length; i++) {
    const a = atr[i] ?? 0;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * a;
    const basicLower = hl2 - multiplier * a;

    if (i === period - 1) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      dir = candles[i].close >= hl2 ? 'UP' : 'DOWN';
    } else {
      const prevClose = candles[i - 1].close;
      finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

      if (dir === 'UP' && candles[i].close < finalLower) {
        dir = 'DOWN';
      } else if (dir === 'DOWN' && candles[i].close > finalUpper) {
        dir = 'UP';
      }
    }

    direction[i] = dir;
    supertrend[i] = Number((dir === 'UP' ? finalLower : finalUpper).toFixed(2));
  }

  return { supertrend, direction };
}

export function computeAllIndicators(candles: Candle[]): TechnicalIndicators {
  if (!candles || candles.length < 2) {
    const fallbackClose = candles?.[0]?.close ?? 100;
    const fallbackHigh = candles?.[0]?.high ?? fallbackClose;
    const fallbackLow = candles?.[0]?.low ?? fallbackClose;
    const fallbackVol = candles?.[0]?.volume ?? 0;
    const emptyNum: (number | null)[] = candles ? candles.map(() => null) : [];
    const emptyDir: ('UP' | 'DOWN' | null)[] = candles ? candles.map(() => null) : [];
    const pivot = Number(((fallbackHigh + fallbackLow + fallbackClose) / 3).toFixed(2));

    return {
      ema20: emptyNum,
      ema50: emptyNum,
      ema200: emptyNum,
      rsi14: emptyNum,
      macdLine: emptyNum,
      signalLine: emptyNum,
      macdHist: emptyNum,
      supertrend: emptyNum,
      supertrendDir: emptyDir,
      latestEma20: fallbackClose,
      latestEma50: fallbackClose,
      latestEma200: fallbackClose,
      latestRsi: 50,
      latestMacd: 0,
      latestMacdSignal: 0,
      latestMacdHist: 0,
      latestSupertrend: Number((fallbackClose * 0.96).toFixed(2)),
      latestSupertrendDir: 'UP',
      avgVolume20: fallbackVol,
      latestVolumeRatio: 1,
      pivot,
      support1: Number((fallbackClose * 0.98).toFixed(2)),
      support2: Number((fallbackClose * 0.96).toFixed(2)),
      resistance1: Number((fallbackClose * 1.02).toFixed(2)),
      resistance2: Number((fallbackClose * 1.04).toFixed(2)),
      atr14: Number((fallbackClose * 0.015).toFixed(2)),
    };
  }

  const closes = candles.map((c) => c.close);
  const ema20 = computeEMA(closes, 20);
  const ema50 = computeEMA(closes, 50);
  const ema200 = computeEMA(closes, 200);
  const rsi14 = computeRSI(closes, 14);
  const { macdLine, signalLine, macdHist } = computeMACD(closes);
  const { supertrend, direction: supertrendDir } = computeSupertrend(candles, 10, 3);
  const atrArr = computeATR(candles, 14);

  const lastIdx = candles.length - 1;
  const lastCandle = candles[lastIdx];

  const volSlice = candles.slice(Math.max(0, lastIdx - 20), lastIdx);
  const avgVolume20 =
    volSlice.length > 0 ? volSlice.reduce((s, c) => s + c.volume, 0) / volSlice.length : lastCandle.volume;
  const latestVolumeRatio = Number((lastCandle.volume / Math.max(1, avgVolume20)).toFixed(2));

  const recentWindow = candles.slice(Math.max(0, lastIdx - 15), lastIdx);
  const safeWindow = recentWindow.length > 0 ? recentWindow : [lastCandle];
  const swingHigh = Math.max(...safeWindow.map((c) => c.high));
  const swingLow = Math.min(...safeWindow.map((c) => c.low));
  const refClose = safeWindow[safeWindow.length - 1].close;
  const pivot = Number(((swingHigh + swingLow + refClose) / 3).toFixed(2));
  const resistance1 = Number((2 * pivot - swingLow).toFixed(2));
  const support1 = Number((2 * pivot - swingHigh).toFixed(2));
  const resistance2 = Number((pivot + (swingHigh - swingLow)).toFixed(2));
  const support2 = Number((pivot - (swingHigh - swingLow)).toFixed(2));

  return {
    ema20,
    ema50,
    ema200,
    rsi14,
    macdLine,
    signalLine,
    macdHist,
    supertrend,
    supertrendDir,
    latestEma20: ema20[lastIdx] ?? lastCandle.close,
    latestEma50: ema50[lastIdx] ?? lastCandle.close,
    latestEma200: ema200[lastIdx] ?? lastCandle.close,
    latestRsi: rsi14[lastIdx] ?? 50,
    latestMacd: macdLine[lastIdx] ?? 0,
    latestMacdSignal: signalLine[lastIdx] ?? 0,
    latestMacdHist: macdHist[lastIdx] ?? 0,
    latestSupertrend: supertrend[lastIdx] ?? Number((lastCandle.close * 0.96).toFixed(2)),
    latestSupertrendDir: supertrendDir[lastIdx] ?? 'UP',
    avgVolume20,
    latestVolumeRatio,
    pivot,
    support1,
    support2,
    resistance1,
    resistance2,
    atr14: Number((atrArr[lastIdx] ?? lastCandle.close * 0.015).toFixed(2)),
  };
}

// ---------- AI 3-PILLAR CONFLUENCE ENGINE & PERSONALIZED TRADE SETUP ----------

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function buildTradeSetup(
  price: number,
  indicators: TechnicalIndicators,
  score: number,
  verdict: Verdict,
  profile: UserProfile,
  styleOverride?: TradingStyle
): TradeSetup {
  const safePrice = Math.max(0.05, safeFinite(price, 100));
  const style = styleOverride ?? profile.style;
  const atr = Math.max(safePrice * 0.008, safeFinite(indicators.atr14, safePrice * 0.015));

  const styleMult: Record<TradingStyle, { slAtr: number; t1Atr: number; t2Atr: number }> = {
    Intraday: { slAtr: 0.9, t1Atr: 1.6, t2Atr: 2.5 },
    Swing: { slAtr: 1.5, t1Atr: 3.1, t2Atr: 5.0 },
    Positional: { slAtr: 2.4, t1Atr: 5.2, t2Atr: 8.5 },
    'Long-Term': { slAtr: 3.5, t1Atr: 8.5, t2Atr: 14.0 },
  };

  const m = styleMult[style];
  const entryLow = Number((safePrice * 0.994).toFixed(2));
  const entryHigh = Number((safePrice * 1.005).toFixed(2));

  // Only anchor SL to Supertrend for Intraday and Swing; keep wider ATR SL intact for Positional & Long-Term
  const atrSl = safePrice - atr * m.slAtr;
  const allowSupertrendAnchor = style === 'Intraday' || style === 'Swing';
  const structuralSl =
    allowSupertrendAnchor &&
    indicators.latestSupertrendDir === 'UP' &&
    indicators.latestSupertrend < safePrice * 0.985 &&
    indicators.latestSupertrend > safePrice * 0.88
      ? Math.max(atrSl, indicators.latestSupertrend * 0.995)
      : atrSl;

  const stopLoss = Number(Math.max(1, Math.min(safePrice * 0.988, structuralSl)).toFixed(2));
  const riskPerShare = Math.max(0.5, safePrice - stopLoss);
  const stopLossPct = Number(((riskPerShare / safePrice) * 100).toFixed(2));

  const target1 = Number(Math.max(safePrice + riskPerShare * 1.8, safePrice + atr * m.t1Atr).toFixed(2));
  const target2 = Number(Math.max(safePrice + riskPerShare * 3.0, safePrice + atr * m.t2Atr).toFixed(2));
  const target1Pct = Number((((target1 - safePrice) / safePrice) * 100).toFixed(2));
  const target2Pct = Number((((target2 - safePrice) / safePrice) * 100).toFixed(2));
  const riskReward = Number(((target1 - safePrice) / riskPerShare).toFixed(2));

  const maxRiskRupees = Math.round((Math.max(0, profile.capital) * profile.riskPct) / 100);
  const qtyByRisk = Math.floor(maxRiskRupees / riskPerShare);
  const qtyByCapital = Math.floor(Math.max(0, profile.capital) / safePrice);
  const rawQty = Math.max(0, Math.min(qtyByRisk, qtyByCapital));

  const isAvoid = verdict === 'AVOID / SELL' || score < 50;
  const suggestedQty = isAvoid ? 0 : rawQty;
  const totalCapitalRequired = isAvoid ? 0 : Number((suggestedQty * safePrice).toFixed(2));

  const action: 'BUY' | 'WAIT' | 'AVOID' =
    verdict === 'STRONG BUY' || verdict === 'ACCUMULATE' ? 'BUY' : verdict === 'WAIT / NEUTRAL' ? 'WAIT' : 'AVOID';

  return {
    style,
    action,
    entryLow,
    entryHigh,
    stopLoss,
    stopLossPct,
    target1,
    target1Pct,
    target2,
    target2Pct,
    riskReward,
    suggestedQty,
    totalCapitalRequired,
    maxRiskRupees,
  };
}

export function computeConfluenceAnalysis(
  stock: StockSeed,
  price: number,
  changePct: number,
  indicators: TechnicalIndicators,
  profile: UserProfile,
  liveOverlay?: LiveGroundedStockOverlay
): ConfluenceAnalysis {
  const f = stock.fundamentals;
  const safePrice = safeFinite(price, stock.basePrice);
  const safeChangePct = safeFinite(changePct, 0);

  // --- 1. TECHNICAL PILLAR (45%) ---
  let tech = 50;
  const technicalItems: PillarItem[] = [];

  const emaBullish = safePrice > indicators.latestEma20 && indicators.latestEma20 > indicators.latestEma50;
  const emaBearish = safePrice < indicators.latestEma20 && indicators.latestEma20 < indicators.latestEma50;
  if (emaBullish) {
    tech += 16;
    technicalItems.push({
      label: 'EMA 20 / 50 Trend',
      value: `Above (${formatINR(indicators.latestEma20, 0)} > ${formatINR(indicators.latestEma50, 0)})`,
      signal: 'bullish',
      note: 'Price trading cleanly above rising 20 & 50 EMAs',
    });
  } else if (emaBearish) {
    tech -= 16;
    technicalItems.push({
      label: 'EMA 20 / 50 Trend',
      value: `Below (${formatINR(indicators.latestEma20, 0)} < ${formatINR(indicators.latestEma50, 0)})`,
      signal: 'bearish',
      note: 'Price trading beneath declining short/medium EMAs',
    });
  } else {
    technicalItems.push({
      label: 'EMA 20 / 50 Trend',
      value: `Consolidating (${formatINR(indicators.latestEma20, 0)})`,
      signal: 'neutral',
      note: 'Price hovering between key moving averages',
    });
  }

  if (indicators.latestSupertrendDir === 'UP') {
    tech += 12;
    technicalItems.push({
      label: 'Supertrend (10,3)',
      value: `Bullish · SL ${formatINR(indicators.latestSupertrend, 1)}`,
      signal: 'bullish',
      note: 'Dynamic trend floor supports upward continuation',
    });
  } else {
    tech -= 12;
    technicalItems.push({
      label: 'Supertrend (10,3)',
      value: `Bearish · Res ${formatINR(indicators.latestSupertrend, 1)}`,
      signal: 'bearish',
      note: 'Downtrend ceiling overhead; wait for flip',
    });
  }

  const rsi = safeFinite(indicators.latestRsi, 50);
  if (rsi >= 50 && rsi <= 68) {
    tech += 11;
    technicalItems.push({
      label: 'RSI (14)',
      value: `${rsi.toFixed(1)} · Sweet Spot`,
      signal: 'bullish',
      note: 'Healthy bullish momentum without extreme exhaustion',
    });
  } else if (rsi < 35) {
    tech += 4;
    technicalItems.push({
      label: 'RSI (14)',
      value: `${rsi.toFixed(1)} · Oversold`,
      signal: 'neutral',
      note: 'Deeply oversold zone; watch for reversal confirmation',
    });
  } else if (rsi > 72) {
    tech -= 6;
    technicalItems.push({
      label: 'RSI (14)',
      value: `${rsi.toFixed(1)} · Overbought`,
      signal: 'bearish',
      note: 'Stretched short-term momentum; prefer pullback entry',
    });
  } else if (rsi < 45) {
    tech -= 9;
    technicalItems.push({
      label: 'RSI (14)',
      value: `${rsi.toFixed(1)} · Weak`,
      signal: 'bearish',
      note: 'Sub-45 momentum indicates seller dominance',
    });
  } else {
    technicalItems.push({
      label: 'RSI (14)',
      value: `${rsi.toFixed(1)} · Neutral`,
      signal: 'neutral',
      note: 'Balanced momentum range',
    });
  }

  if (indicators.latestMacdHist > 0) {
    tech += 9;
    technicalItems.push({
      label: 'MACD (12,26,9)',
      value: `+${indicators.latestMacdHist.toFixed(2)} Bullish`,
      signal: 'bullish',
      note: 'MACD line above signal with positive histogram',
    });
  } else {
    tech -= 9;
    technicalItems.push({
      label: 'MACD (12,26,9)',
      value: `${indicators.latestMacdHist.toFixed(2)} Bearish`,
      signal: 'bearish',
      note: 'Negative histogram shows downward momentum drag',
    });
  }

  const vr = safeFinite(indicators.latestVolumeRatio, 1);
  if (vr >= 1.75 && safeChangePct >= 0) {
    tech += 12;
    technicalItems.push({
      label: 'Volume Surge',
      value: `${vr.toFixed(2)}x Avg (Breakout)`,
      signal: 'bullish',
      note: 'Heavy institutional volume confirming price rise',
    });
  } else if (vr >= 1.6 && safeChangePct < 0) {
    tech -= 10;
    technicalItems.push({
      label: 'Volume Surge',
      value: `${vr.toFixed(2)}x Avg (Selling)`,
      signal: 'bearish',
      note: 'Elevated volume on red candle suggests distribution',
    });
  } else {
    tech += vr >= 1.15 ? 4 : 0;
    technicalItems.push({
      label: 'Volume Ratio',
      value: `${vr.toFixed(2)}x 20-Day Avg`,
      signal: 'neutral',
      note: 'Normal liquidity participation',
    });
  }

  const technicalScore = Math.round(clamp(tech, 15, 97));

  // --- 2. INDIAN FUNDAMENTAL PILLAR (35%) ---
  let fund = 52;
  const fundamentalItems: PillarItem[] = [];

  if (f.pe <= f.sectorPe * 1.05) {
    fund += 12;
    fundamentalItems.push({
      label: 'Valuation (P/E vs Sector)',
      value: `${f.pe.toFixed(1)}x vs ${f.sectorPe.toFixed(1)}x`,
      signal: 'bullish',
      note: 'Reasonably valued relative to NSE sector peers',
    });
  } else if (f.pe > f.sectorPe * 1.55) {
    fund -= 10;
    fundamentalItems.push({
      label: 'Valuation (P/E vs Sector)',
      value: `${f.pe.toFixed(1)}x vs ${f.sectorPe.toFixed(1)}x`,
      signal: 'bearish',
      note: 'Rich premium valuation leaves less margin of safety',
    });
  } else {
    fund += 2;
    fundamentalItems.push({
      label: 'Valuation (P/E vs Sector)',
      value: `${f.pe.toFixed(1)}x vs ${f.sectorPe.toFixed(1)}x`,
      signal: 'neutral',
      note: 'Slight quality premium over sector median',
    });
  }

  if (f.roe >= 18) {
    fund += 13;
    fundamentalItems.push({
      label: 'Return on Equity (ROE)',
      value: `${f.roe.toFixed(1)}%`,
      signal: 'bullish',
      note: 'Superior capital efficiency above 18%',
    });
  } else if (f.roe >= 12) {
    fund += 5;
    fundamentalItems.push({
      label: 'Return on Equity (ROE)',
      value: `${f.roe.toFixed(1)}%`,
      signal: 'neutral',
      note: 'Steady mid-teen return on shareholder equity',
    });
  } else {
    fund -= 10;
    fundamentalItems.push({
      label: 'Return on Equity (ROE)',
      value: `${f.roe.toFixed(1)}%`,
      signal: 'bearish',
      note: 'Sub-12% ROE lags top Nifty compounders',
    });
  }

  const profitGrowthStr = formatSignedPct(f.profitGrowthYoY);
  const revGrowthStr = formatSignedPct(f.revenueGrowthYoY);

  if (f.profitGrowthYoY >= 15) {
    fund += 12;
    fundamentalItems.push({
      label: 'YoY Profit / Rev Growth',
      value: `${profitGrowthStr} / ${revGrowthStr}`,
      signal: 'bullish',
      note: 'Strong earnings expansion powering re-rating',
    });
  } else if (f.profitGrowthYoY < 0) {
    fund -= 14;
    fundamentalItems.push({
      label: 'YoY Profit / Rev Growth',
      value: `${profitGrowthStr} / ${revGrowthStr}`,
      signal: 'bearish',
      note: 'Earnings contraction weighing on institutional appetite',
    });
  } else {
    fund += 4;
    fundamentalItems.push({
      label: 'YoY Profit / Rev Growth',
      value: `${profitGrowthStr} / ${revGrowthStr}`,
      signal: 'neutral',
      note: 'Moderate single-to-low-double digit earnings pace',
    });
  }

  // Promoter Holding & Pledge (never hardcode "0% Pledge" when promoterPledge > 0)
  const hasPledge = f.promoterPledge > 0;
  const pledgeLabel = hasPledge ? `${f.promoterPledge.toFixed(1)}% Pledge` : '0% Pledge';
  if (f.promoterPledge > 3) {
    fund -= 11;
    fundamentalItems.push({
      label: 'Promoter Holding / Pledge',
      value: `${f.promoterHolding.toFixed(1)}% · ${f.promoterPledge.toFixed(1)}% Pledged`,
      signal: 'bearish',
      note: 'Elevated promoter share pledge warrants extra caution',
    });
  } else if (f.promoterHolding >= 50) {
    fund += hasPledge ? 7 : 11;
    fundamentalItems.push({
      label: 'Promoter Holding / Pledge',
      value: `${f.promoterHolding.toFixed(1)}% · ${pledgeLabel}`,
      signal: hasPledge ? 'neutral' : 'bullish',
      note: hasPledge
        ? 'High promoter ownership with minor share pledge to monitor'
        : 'Strong promoter skin-in-the-game with clean unpledged shares',
    });
  } else {
    fund += hasPledge ? 1 : 4;
    fundamentalItems.push({
      label: 'Promoter Holding / Pledge',
      value:
        f.promoterHolding === 0
          ? `Professionally Managed · ${pledgeLabel}`
          : `${f.promoterHolding.toFixed(1)}% · ${pledgeLabel}`,
      signal: 'neutral',
      note: hasPledge
        ? 'Monitor minor promoter pledge alongside institutional holding'
        : 'Institutionally governed with zero pledge overhang',
    });
  }

  const isBankSector = stock.sector === 'NIFTY BANK';
  if (!isBankSector && f.debtToEquity <= 0.3) {
    fund += 8;
    fundamentalItems.push({
      label: 'Debt-to-Equity',
      value: `${f.debtToEquity.toFixed(2)}x (Low Debt)`,
      signal: 'bullish',
      note: 'Fortress balance sheet insulated from rate hikes',
    });
  } else if (!isBankSector && f.debtToEquity > 1.1) {
    fund -= 8;
    fundamentalItems.push({
      label: 'Debt-to-Equity',
      value: `${f.debtToEquity.toFixed(2)}x (Elevated)`,
      signal: 'bearish',
      note: 'Higher financial leverage increases interest sensitivity',
    });
  } else {
    fundamentalItems.push({
      label: 'Debt-to-Equity',
      value: isBankSector ? 'Banking Capital Norm' : `${f.debtToEquity.toFixed(2)}x`,
      signal: 'neutral',
      note: isBankSector ? 'Evaluate via CAR & GNPA for lenders' : 'Manageable leverage profile',
    });
  }

  const fundamentalScore = Math.round(clamp(fund, 24, 96));

  // --- 3. SENTIMENT & FLOW PILLAR (20%) ---
  const dynamicBuyerPct = Math.round(clamp(stock.trend.buyerRatio + safeChangePct * 2.2, 26, 84));
  let sent = 50;
  const sentimentItems: PillarItem[] = [];

  if (dynamicBuyerPct >= 60) {
    sent += 18;
    sentimentItems.push({
      label: 'Buyers vs. Sellers Flow',
      value: `${dynamicBuyerPct}% Buyers`,
      signal: 'bullish',
      note: 'Order-flow volume skewed decisively toward buyers',
    });
  } else if (dynamicBuyerPct <= 44) {
    sent -= 18;
    sentimentItems.push({
      label: 'Buyers vs. Sellers Flow',
      value: `${dynamicBuyerPct}% Buyers (${100 - dynamicBuyerPct}% Sellers)`,
      signal: 'bearish',
      note: 'Supply pressure outpacing bid absorption',
    });
  } else {
    sentimentItems.push({
      label: 'Buyers vs. Sellers Flow',
      value: `${dynamicBuyerPct}% Buyers`,
      signal: 'neutral',
      note: 'Two-way balanced participation',
    });
  }

  if (f.deliveryPct >= 56) {
    sent += 14;
    sentimentItems.push({
      label: 'NSE Delivery %',
      value: `${f.deliveryPct.toFixed(1)}% (High)`,
      signal: 'bullish',
      note: 'High Demat delivery confirms positional accumulation',
    });
  } else if (f.deliveryPct < 45) {
    sent -= 8;
    sentimentItems.push({
      label: 'NSE Delivery %',
      value: `${f.deliveryPct.toFixed(1)}% (Speculative)`,
      signal: 'bearish',
      note: 'Lower delivery ratio indicates heavy intraday churn',
    });
  } else {
    sent += 4;
    sentimentItems.push({
      label: 'NSE Delivery %',
      value: `${f.deliveryPct.toFixed(1)}%`,
      signal: 'neutral',
      note: 'Standard institutional delivery band',
    });
  }

  if (stock.trend.institutionalBias === 'Accumulating') sent += 10;
  else if (stock.trend.institutionalBias === 'Distributing') sent -= 10;

  if (liveOverlay) {
    const safeDelta = Number.isFinite(liveOverlay.sentimentDelta)
      ? clamp(liveOverlay.sentimentDelta, -15, 15)
      : 0;
    sent += safeDelta;
    sentimentItems.push({
      label: 'Live Grounded News Mood',
      value: `${liveOverlay.sentiment} (Live Search)`,
      signal:
        liveOverlay.sentiment === 'Bullish'
          ? 'bullish'
          : liveOverlay.sentiment === 'Bearish'
          ? 'bearish'
          : 'neutral',
      note: liveOverlay.liveSummary.slice(0, 110) + (liveOverlay.liveSummary.length > 110 ? '…' : ''),
    });
  } else {
    sentimentItems.push({
      label: 'Institutional Flow Bias',
      value: stock.trend.institutionalBias,
      signal:
        stock.trend.institutionalBias === 'Accumulating'
          ? 'bullish'
          : stock.trend.institutionalBias === 'Distributing'
          ? 'bearish'
          : 'neutral',
      note: 'Click "Fetch Live NSE Price & News" for real-time Google Search news sentiment',
    });
  }

  const sentimentScore = Math.round(clamp(sent, 18, 96));

  // --- WEIGHTED CONFLUENCE SCORE (45% Tech + 35% Fund + 20% Sentiment) ---
  const score = Math.round(technicalScore * 0.45 + fundamentalScore * 0.35 + sentimentScore * 0.2);

  let verdict: Verdict = 'WAIT / NEUTRAL';
  if (score >= 80) verdict = 'STRONG BUY';
  else if (score >= 66) verdict = 'ACCUMULATE';
  else if (score >= 50) verdict = 'WAIT / NEUTRAL';
  else verdict = 'AVOID / SELL';

  let bestStyle: TradingStyle = 'Swing';
  if (indicators.latestVolumeRatio >= 1.95 && Math.abs(safeChangePct) >= 1.8) bestStyle = 'Intraday';
  else if (f.roe >= 22 && f.debtToEquity <= 0.3 && f.deliveryPct >= 58) bestStyle = 'Long-Term';
  else if (technicalScore >= 72 && fundamentalScore >= 65) bestStyle = 'Positional';

  const setup = buildTradeSetup(safePrice, indicators, score, verdict, profile);

  // --- TRANSPARENT BULLISH & RISK CHECKLISTS (ENGLISH & SIMPLE HINGLISH) ---
  const bullishReasonsEn: string[] = [];
  const riskWarningsEn: string[] = [];
  const bullishReasonsHi: string[] = [];
  const riskWarningsHi: string[] = [];

  if (emaBullish) {
    bullishReasonsEn.push(
      `Price (${formatINR(safePrice)}) holds cleanly above EMA 20 (${formatINR(indicators.latestEma20)}) and EMA 50 (${formatINR(indicators.latestEma50)}).`
    );
    bullishReasonsHi.push(
      `Stock ka price (${formatINR(safePrice)}) apne 20 aur 50 din ke average (EMA) ke upar strong uptrend mein hai.`
    );
  }
  if (indicators.latestSupertrendDir === 'UP') {
    bullishReasonsEn.push(
      `Supertrend (10,3) is bullish with dynamic trailing floor near ${formatINR(indicators.latestSupertrend)}.`
    );
    bullishReasonsHi.push(
      `Supertrend indicator green (bullish) hai aur ${formatINR(indicators.latestSupertrend)} par mazboot support bana raha hai.`
    );
  }
  if (vr >= 1.6 && safeChangePct >= 0) {
    bullishReasonsEn.push(
      `Volume surge of ${vr.toFixed(2)}x 20-day average confirms institutional participation on upside.`
    );
    bullishReasonsHi.push(
      `Aaj normal se ${vr.toFixed(2)}x zyada volume ke saath buying aa rahi hai — bade players active hain.`
    );
  }
  if (f.deliveryPct >= 56) {
    bullishReasonsEn.push(`High NSE Delivery of ${f.deliveryPct.toFixed(1)}% shows positional Demat accumulation.`);
    bullishReasonsHi.push(
      `${f.deliveryPct.toFixed(1)}% high Delivery % dikhata hai ki log sirf intraday nahi, hold karne ke liye khareed rahe hain.`
    );
  }
  if (f.roe >= 18) {
    bullishReasonsEn.push(
      `Strong Indian fundamentals: ROE ${f.roe.toFixed(1)}% with ${profitGrowthStr} YoY profit growth.`
    );
    bullishReasonsHi.push(
      `Company ka business solid hai: ${f.roe.toFixed(1)}% ROE aur pichle saal ke mukable ${profitGrowthStr} profit change.`
    );
  }
  if (bullishReasonsEn.length < 3) {
    bullishReasonsEn.push(
      `Pivot support zone near ${formatINR(indicators.support1)} provides a defined risk boundary for disciplined setups.`
    );
    bullishReasonsHi.push(
      `${formatINR(indicators.support1)} ke aas-paas chart support hai, jisse Stop-Loss plan karna aasan hota hai.`
    );
  }

  if (safePrice >= indicators.resistance1 * 0.985) {
    riskWarningsEn.push(
      `Trading close to immediate Pivot Resistance (${formatINR(indicators.resistance1)}); avoid chasing vertical spikes.`
    );
    riskWarningsHi.push(
      `Price resistance (${formatINR(indicators.resistance1)}) ke bahut kareeb hai — bhaagte hue stock ke peeche mat bhaago, dip ka wait karo.`
    );
  }
  if (f.pe > f.sectorPe * 1.35) {
    riskWarningsEn.push(
      `Valuation P/E (${f.pe.toFixed(1)}x) sits at a premium to sector average (${f.sectorPe.toFixed(1)}x), amplifying earnings-miss risk.`
    );
    riskWarningsHi.push(
      `P/E ratio (${f.pe.toFixed(1)}x) sector ke average (${f.sectorPe.toFixed(1)}x) se mehenga hai, toh result kharab aane par tez girawat ho sakti hai.`
    );
  }
  if (rsi < 35) {
    riskWarningsEn.push(
      `RSI (${rsi.toFixed(1)}) is deeply oversold — catching falling knives before Supertrend flips carries drawdown risk.`
    );
    riskWarningsHi.push(
      `RSI (${rsi.toFixed(1)}) bahut gir chuka hai (oversold) — bina reversal confirmation ke jaldi entry mat lo.`
    );
  } else if (rsi > 70) {
    riskWarningsEn.push(`RSI (${rsi.toFixed(1)}) is elevated; short-term profit booking can trigger a 2–4% pullback.`);
    riskWarningsHi.push(`RSI (${rsi.toFixed(1)}) kaafi upar hai — short-term profit booking se 2–4% ki girawat aa sakti hai.`);
  }
  if (f.promoterPledge > 2) {
    riskWarningsEn.push(
      `Promoter pledge of ${f.promoterPledge.toFixed(1)}% adds governance risk during broad market selloffs.`
    );
    riskWarningsHi.push(
      `Promoters ne ${f.promoterPledge.toFixed(1)}% shares pledge (girvi) rakhe hain — market girne par pressure badh sakta hai.`
    );
  }
  if (!isBankSector && f.debtToEquity > 1.0) {
    riskWarningsEn.push(`Elevated Debt-to-Equity (${f.debtToEquity.toFixed(2)}x) makes margins sensitive to borrowing costs.`);
    riskWarningsHi.push(`Company par karz (Debt-to-Equity ${f.debtToEquity.toFixed(2)}x) thoda zyada hai.`);
  }
  if (riskWarningsEn.length < 2) {
    riskWarningsEn.push(
      `Never risk more than ${profile.riskPct}% of capital (${formatINR(setup.maxRiskRupees, 0)}) on a single trade; honor Stop-Loss strictly.`
    );
    riskWarningsHi.push(
      `Ek trade mein apne capital ka ${profile.riskPct}% (${formatINR(setup.maxRiskRupees, 0)}) se zyada risk kabhi mat lo aur Stop-Loss hamesha lagao.`
    );
  }

  return {
    score,
    verdict,
    technicalScore,
    fundamentalScore,
    sentimentScore,
    technicalItems,
    fundamentalItems,
    sentimentItems,
    bullishReasonsEn: bullishReasonsEn.slice(0, 4),
    riskWarningsEn: riskWarningsEn.slice(0, 3),
    bullishReasonsHi: bullishReasonsHi.slice(0, 4),
    riskWarningsHi: riskWarningsHi.slice(0, 3),
    buyerPressurePct: dynamicBuyerPct,
    bestStyle,
    setup,
  };
}

// ---------- 2026 INDIAN STATUTORY CHARGES & BREAKEVEN CALCULATOR ----------
// NSE Equity Delivery & Intraday charges (Discount broker model + 2026 post-IPFT NSE rate & DP charges)

function computeRoundTripCharges(
  qty: number,
  buyPrice: number,
  sellPrice: number,
  tradeType: 'Delivery' | 'Intraday'
) {
  const buyVal = qty * buyPrice;
  const sellVal = qty * sellPrice;
  const turnover = buyVal + sellVal;

  // Brokerage: ₹0 for Equity Delivery (CNC); min(₹20, 0.03%) per side for Intraday (MIS)
  const brokerage =
    tradeType === 'Delivery'
      ? 0
      : Math.min(20, buyVal * 0.0003) + Math.min(20, sellVal * 0.0003);

  // STT rounded to nearest whole rupee per SEBI/Income Tax rules
  const stt =
    tradeType === 'Delivery'
      ? Math.round(buyVal * 0.001) + Math.round(sellVal * 0.001)
      : Math.round(sellVal * 0.00025);

  // 2026 NSE Equity Cash Exchange Transaction Charge: 0.00307% (post-IPFT merger)
  const exchangeTxnCharge = turnover * 0.0000307;

  // SEBI Turnover Fees: ₹10 per crore (0.0001%)
  const sebiCharges = turnover * 0.000001;

  // Stamp Duty (Buy side only, rounded to nearest rupee): 0.015% Delivery, 0.003% Intraday
  const stampDuty =
    tradeType === 'Delivery' ? Math.round(buyVal * 0.00015) : Math.round(buyVal * 0.00003);

  // 18% GST on (Brokerage + SEBI Charges + Exchange Txn Charge)
  const gst = (brokerage + sebiCharges + exchangeTxnCharge) * 0.18;

  // CDSL/NSDL Sell-side DP Charge on Equity Delivery (~₹15.34 incl. 18% GST)
  const dpCharges = tradeType === 'Delivery' && sellVal > 0 ? 15.34 : 0;

  const totalCharges = brokerage + stt + exchangeTxnCharge + sebiCharges + stampDuty + gst + dpCharges;

  return {
    buyVal,
    sellVal,
    turnover,
    brokerage,
    stt,
    exchangeTxnCharge,
    sebiCharges,
    stampDuty,
    gst,
    dpCharges,
    totalCharges,
  };
}

export function calculateIndianTradeCharges(params: {
  qty: number;
  buyPrice: number;
  sellPrice: number;
  tradeType: 'Delivery' | 'Intraday';
  stopLossPrice?: number;
}): IndianChargesBreakdown {
  const safeQty = Math.max(0, Math.floor(safeFinite(params.qty, 0)));
  const safeBuy = Math.max(0, safeFinite(params.buyPrice, 0));
  const safeSell = Math.max(0, safeFinite(params.sellPrice, 0));
  const { tradeType, stopLossPrice } = params;

  if (safeQty === 0 || safeBuy === 0) {
    return {
      turnover: 0,
      brokerage: 0,
      stt: 0,
      exchangeTxnCharge: 0,
      sebiCharges: 0,
      stampDuty: 0,
      gst: 0,
      dpCharges: 0,
      totalCharges: 0,
      breakevenPoints: 0,
      grossProfit: 0,
      netProfitAfterTax: 0,
      maxLossWithCharges: 0,
    };
  }

  const targetCalc = computeRoundTripCharges(safeQty, safeBuy, safeSell, tradeType);

  // True flat breakeven evaluated at sellPrice === buyPrice
  const flatCalc = computeRoundTripCharges(safeQty, safeBuy, safeBuy, tradeType);
  const breakevenPoints = flatCalc.totalCharges / safeQty;

  const grossProfit = targetCalc.sellVal - targetCalc.buyVal;
  const netProfitAfterTax = grossProfit - targetCalc.totalCharges;

  // Actual stop-loss max loss evaluated with exit charges at sellPrice === stopLossPrice
  let maxLossWithCharges = 0;
  if (
    typeof stopLossPrice === 'number' &&
    Number.isFinite(stopLossPrice) &&
    stopLossPrice > 0 &&
    stopLossPrice < safeBuy
  ) {
    const slCalc = computeRoundTripCharges(safeQty, safeBuy, stopLossPrice, tradeType);
    maxLossWithCharges = (safeBuy - stopLossPrice) * safeQty + slCalc.totalCharges;
  }

  return {
    turnover: Number(targetCalc.turnover.toFixed(2)),
    brokerage: Number(targetCalc.brokerage.toFixed(2)),
    stt: Number(targetCalc.stt.toFixed(2)),
    exchangeTxnCharge: Number(targetCalc.exchangeTxnCharge.toFixed(2)),
    sebiCharges: Number(targetCalc.sebiCharges.toFixed(2)),
    stampDuty: Number(targetCalc.stampDuty.toFixed(2)),
    gst: Number(targetCalc.gst.toFixed(2)),
    dpCharges: Number(targetCalc.dpCharges.toFixed(2)),
    totalCharges: Number(targetCalc.totalCharges.toFixed(2)),
    breakevenPoints: Number(breakevenPoints.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    netProfitAfterTax: Number(netProfitAfterTax.toFixed(2)),
    maxLossWithCharges: Number(maxLossWithCharges.toFixed(2)),
  };
}
