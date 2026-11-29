export type Confidence = "low" | "medium" | "high";
export type OptionSide = "CE" | "PE";
export type PaperAction = "BUY_CE" | "BUY_PE" | "SELL_CE" | "SELL_PE";
export type MarketStatus = "open" | "closed" | "pre-open" | "after-hours";
export type MoneynessFilter = "ALL" | "ITM" | "ATM" | "OTM";

export interface OptionUnderlying {
  symbol: string;
  name: string;
  kind: "index" | "stock" | "commodity";
  quoteSymbol?: string;
  exchange: string;
  instrument_key?: string;
  strikeStep: number;
  lotSize: number;
  basePrice?: number;
}

export interface UnderlyingQuote {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  marketStatus: MarketStatus;
  timestamp: string;
}

export interface OptionLeg {
  contractSymbol: string;
  strike: number;
  type: OptionSide;
  ltp: number;
  change: number;
  changePercent: number;
  volume: number;
  oi: number;
  oiChange: number;
  bid: number;
  ask: number;
  iv: number | null;
  delta?: number | null;
  theta?: number | null;
  gamma?: number | null;
  vega?: number | null;
  spread: number;
  moneyness: "ITM" | "ATM" | "OTM";
}

export interface OptionChainRow {
  strike: number;
  call: OptionLeg;
  put: OptionLeg;
  isAtm: boolean;
}

export interface OptionChainResponse {
  underlying: OptionUnderlying;
  quote: UnderlyingQuote;
  expiries: string[];
  expiry: string;
  atmStrike: number;
  strikeStep: number;
  rows: OptionChainRow[];
  generatedAt: string;
  meta: {
    source: string;
    ivAvailable: boolean;
    cacheHit: boolean;
  };
}

export interface DashboardResponse {
  underlying: OptionUnderlying;
  quote: UnderlyingQuote;
  expiries: string[];
  expiry: string;
  atmStrike: number;
  strikeStep: number;
  generatedAt: string;
  meta: {
    source: string;
    ivAvailable: boolean;
    cacheHit: boolean;
  };
}

export interface ConfidenceMetric {
  value: string;
  confidence: Confidence;
}

export interface AnalyticsResponse {
  generatedAt: string;
  underlying: string;
  expiry: string;
  analytics: {
    pcr: ConfidenceMetric;
    maxPain: ConfidenceMetric;
    largestCallOi: ConfidenceMetric;
    largestPutOi: ConfidenceMetric;
    highestOiChange: ConfidenceMetric;
    ivSummary: ConfidenceMetric;
    supportEstimate: ConfidenceMetric;
    resistanceEstimate: ConfidenceMetric;
  };
}

export interface UpstoxStatus {
  connected: boolean;
  authMode: "none" | "env-token" | "oauth";
  userId?: string;
  broker?: string;
  message?: string;
}

export interface ChartCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface WatchlistItem {
  id: string;
  contractSymbol: string;
  underlying: string;
  expiry: string;
  strike: number;
  side: OptionSide;
  pinned: boolean;
  createdAt: string;
}

export interface ChargeBreakdown {
  brokerage: number;
  stt: number;
  exchangeCharge: number;
  gst: number;
  sebiCharge: number;
  stampDuty: number;
  total: number;
}

export interface PaperPosition {
  id: string;
  contractSymbol: string;
  underlying: string;
  expiry: string;
  strike: number;
  side: OptionSide;
  action: string;
  qty: number;
  entryPrice: number;
  exitPrice: number | null;
  grossPnl: number | null;
  netPnl: number | null;
  entryCharges: ChargeBreakdown;
  exitCharges: ChargeBreakdown | null;
  endingBalance: number | null;
  status: "OPEN" | "CLOSED";
  timestamp: string;
  exitTimestamp: string | null;
  notes: string;
  /** Live mark price supplied by the backend auto-trader (open positions only). */
  currentLtp?: number | null;
  /** Legacy combined P&L field, kept for older ledger rows. */
  pnl?: number | null;
  createdAt?: string;
}

/** Payload produced by the order ticket before it is sent to the API. */
export interface NewPaperOrder {
  contractSymbol: string;
  underlying: string;
  expiry: string;
  strike: number;
  side: OptionSide;
  action: "BUY" | "SELL";
  qty: number;
  entry: number;
  exit: number | null;
  notes: string;
}

export interface LedgerState {
  balance: number;
  totalPnl: number;
  avgProfit: number;
  latestTradePnl: number;
  trades: PaperPosition[];
  pendingSignals?: any[];
}

/** One paper trade written by a Python strategy (OPTIONS/reports/*_ledger.json). */
export interface ModelTrade {
  id: string;
  strategy: string;
  strategyKey: string;
  variant: string | null;
  day: string | null;
  underlying: string | null;
  expiry: string | null;
  status: "OPEN" | "CLOSED" | "SKIPPED" | "NEEDS_EXIT_PRICE" | "NEEDS_SETTLE_PRICE" | string;
  description: string;
  lots: number | null;
  qty: number | null;
  entryPrice: number | null;
  exitPrice: number | null;
  maxLoss: number | null;
  netPnl: number | null;
  returnOnPremiumPct: number | null;
  markPnl: number | null;
  amount: number | null;
  holding: string | null;
  entryLevel: number | null;
  exitLevel: number | null;
  openedAt: string | null;
  closedAt: string | null;
  exitReason: string | null;
  exitBasis: string | null;
  reason: string | null;
  dayGainPct: number | null;
}

export interface ModelGroup {
  key: "overnight" | "index" | string;
  name: string;
  about: string;
  trades: ModelTrade[];
  startDay: string | null;
  holding: string | null;
  summary: {
    capital: number | null;
    accountValue: number | null;
    returnPct: number | null;
    /** Estimated income tax on closed trades, per financial year (OPTIONS/config/tax.yaml). */
    estTax: number;
    netAfterTax: number;
    returnAfterTaxPct: number | null;
    closedTrades: number;
    openTrades: number;
    skippedTrades: number;
    wins: number;
    winRate: number | null;
    totalPnl: number;
    avgPnl: number | null;
    monthPnl: number;
    monthLimit: number | null;
    monthRoomLeft: number | null;
  };
  limits: { capital: number; maxLossPerTradePct: number; maxLossPerMonthPct: number; enabled: boolean } | null;
}

/** /api/model-ledger: the Python strategies' paper trades, one group per model, results after charges. */
export interface ModelLedgerState {
  models: ModelGroup[];
  tax: { foBusinessPct: number; equityShortTermPct: number; equityLongTermPct: number; liquidFundPct: number };
  month: string;
  generatedAt: string;
}

export interface ChainFilters {
  strikeCount: number;
  moneyness: MoneynessFilter;
  minLiquidity: number;
  strikeQuery: string;
  autoRefresh: boolean;
}
