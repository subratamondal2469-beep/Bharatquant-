export type WorkspaceTab = 'pulse' | 'scanner' | 'analyze' | 'guru' | 'portfolio';

export type TradingStyle = 'Intraday' | 'Swing' | 'Positional' | 'Long-Term';
export type RiskLevel = 1 | 2 | 3;
export type ExplanationMode = 'English' | 'Hinglish';
export type ThemeMode = 'dark' | 'light';
export type Timeframe = '5m' | '15m' | '1H' | '1D' | '1W';
export type CapSize = 'Large Cap' | 'Mid Cap';

export type SectorName =
  | 'NIFTY BANK'
  | 'NIFTY IT'
  | 'NIFTY AUTO'
  | 'NIFTY PHARMA'
  | 'FMCG & CONSUMER'
  | 'NIFTY ENERGY'
  | 'INFRA & METALS'
  | 'DEFENCE & PSU'
  | 'TELECOM & TECH';

export type Verdict = 'STRONG BUY' | 'ACCUMULATE' | 'WAIT / NEUTRAL' | 'AVOID / SELL';

export interface Candle {
  time: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndianFundamentals {
  pe: number;
  sectorPe: number;
  roe: number;
  revenueGrowthYoY: number;
  profitGrowthYoY: number;
  debtToEquity: number;
  promoterHolding: number;
  promoterPledge: number;
  deliveryPct: number;
  dividendYield: number;
  marketCapCr: number;
}

export interface StockTrendConfig {
  seed: number;
  drift: number;        // Long-term slope
  recentBias: number;   // Recent 18-candle momentum bias (drives real RSI/EMA/MACD)
  volatility: number;   // Daily % std dev
  volumeSurge: number;  // Multiplier on latest candles (>1.8 triggers breakout)
  buyerRatio: number;   // Baseline buyer order flow % (35..78)
  institutionalBias: 'Accumulating' | 'Neutral' | 'Distributing';
}

export interface StockSeed {
  symbol: string;
  name: string;
  sector: SectorName;
  capSize: CapSize;
  basePrice: number;
  prevClose: number;
  week52Low: number;
  week52High: number;
  fundamentals: IndianFundamentals;
  trend: StockTrendConfig;
  about: string;
}

export interface TechnicalIndicators {
  ema20: (number | null)[];
  ema50: (number | null)[];
  ema200: (number | null)[];
  rsi14: (number | null)[];
  macdLine: (number | null)[];
  signalLine: (number | null)[];
  macdHist: (number | null)[];
  supertrend: (number | null)[];
  supertrendDir: ('UP' | 'DOWN' | null)[];
  latestEma20: number;
  latestEma50: number;
  latestEma200: number;
  latestRsi: number;
  latestMacd: number;
  latestMacdSignal: number;
  latestMacdHist: number;
  latestSupertrend: number;
  latestSupertrendDir: 'UP' | 'DOWN';
  avgVolume20: number;
  latestVolumeRatio: number;
  pivot: number;
  support1: number;
  support2: number;
  resistance1: number;
  resistance2: number;
  atr14: number;
}

export interface PillarItem {
  label: string;
  value: string;
  signal: 'bullish' | 'neutral' | 'bearish';
  note: string;
}

export interface TradeSetup {
  style: TradingStyle;
  action: 'BUY' | 'WAIT' | 'AVOID';
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  stopLossPct: number;
  target1: number;
  target1Pct: number;
  target2: number;
  target2Pct: number;
  riskReward: number;
  suggestedQty: number;
  totalCapitalRequired: number;
  maxRiskRupees: number;
  sizingWarning?: string;
}

export interface LiveGroundedStockOverlay {
  symbol: string;
  livePrice?: number | null;
  dayChangePct?: number | null;
  liveSummary: string;
  livePriceNote?: string;
  sentiment: 'Bullish' | 'Neutral' | 'Bearish';
  sentimentDelta: number; // -8 to +8 adjustment to Sentiment Pillar
  keyDrivers: string[];
  sources: CitationSource[];
  updatedAt: number;
  isLiveGrounded?: boolean;
  isGrounded?: boolean;
  cached?: boolean;
  modelUsed?: string;
}

export interface ConfluenceAnalysis {
  score: number; // 0..100
  verdict: Verdict;
  technicalScore: number; // 0..100 (weight 45%)
  fundamentalScore: number; // 0..100 (weight 35%)
  sentimentScore: number; // 0..100 (weight 20%)
  technicalItems: PillarItem[];
  fundamentalItems: PillarItem[];
  sentimentItems: PillarItem[];
  bullishReasonsEn: string[];
  riskWarningsEn: string[];
  bullishReasonsHi: string[];
  riskWarningsHi: string[];
  buyerPressurePct: number;
  bestStyle: TradingStyle;
  setup: TradeSetup;
}

export interface ComputedStock {
  seed: StockSeed;
  price: number;
  change: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  candles1D: Candle[];
  indicators: TechnicalIndicators;
  analysis: ConfluenceAnalysis;
  liveOverlay?: LiveGroundedStockOverlay;
}

export interface BenchmarkIndex {
  id: string;
  name: string;
  value: number;
  prevClose: number;
  change: number;
  changePct: number;
  isVolatility?: boolean;
}

export interface CitationSource {
  title: string;
  uri: string;
}

export interface FiiDiiSnapshot {
  dateLabel: string;
  fiiNetCr: number;
  diiNetCr: number;
  interpretation: string;
  sources: CitationSource[];
  updatedAt: number;
  isLiveGrounded: boolean;
  isGrounded?: boolean;
  cached?: boolean;
  modelUsed?: string;
}

export interface MarketBriefSnapshot {
  headline: string;
  summary: string;
  niftyDriver: string;
  sectorFocus: string;
  globalRbiCues: string;
  sources: CitationSource[];
  updatedAt: number;
  isLiveGrounded: boolean;
  isGrounded?: boolean;
  cached?: boolean;
  modelUsed?: string;
}

export interface UserProfile {
  capital: number;
  style: TradingStyle;
  riskPct: RiskLevel;
  language: ExplanationMode;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  name: string;
  tradeType: 'Delivery' | 'Intraday';
  qty: number;
  entryPrice: number;
  stopLoss: number;
  target: number;
  autoTrigger: boolean;
  openedAt: number;
  setupScore: number;
}

export interface ClosedTrade {
  id: string;
  symbol: string;
  name: string;
  tradeType: 'Delivery' | 'Intraday';
  qty: number;
  entryPrice: number;
  exitPrice: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  pnlPct: number;
  exitReason: 'Manual Square Off' | 'Target Hit (Auto)' | 'Stop-Loss Hit (Auto)';
  openedAt: number;
  closedAt: number;
  note: string;
}

export interface CustomAlert {
  id: string;
  symbol: string;
  type: 'PRICE_ABOVE' | 'PRICE_BELOW' | 'SCORE_ABOVE';
  threshold: number;
  active: boolean;
  triggered: boolean;
  triggeredAt?: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mentionedSymbols?: string[];
  sources?: CitationSource[];
  modelUsed?: string;
  timestamp: number;
  isError?: boolean;
}

export interface IndianChargesBreakdown {
  turnover: number;
  brokerage: number;
  stt: number;
  exchangeTxnCharge: number;
  sebiCharges: number;
  stampDuty: number;
  gst: number;
  dpCharges?: number;
  totalCharges: number;
  breakevenPoints: number;
  grossProfit: number;
  netProfitAfterTax: number;
  maxLossWithCharges: number;
}

export interface ToastItem {
  id: string;
  title: string;
  message: string;
  tone: 'emerald' | 'coral' | 'indigo' | 'amber';
}

export interface AcademyLesson {
  id: string;
  title: string;
  duration: string;
  level: 'Beginner' | 'Essential' | 'Pro Edge';
  summary: string;
  hinglishHook: string;
  keyPoints: string[];
  visualExample: {
    label: string;
    metricA: string;
    metricB: string;
    verdict: string;
  };
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}
