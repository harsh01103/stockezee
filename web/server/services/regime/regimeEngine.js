/**
 * Market Regime Engine
 * Fetches real NIFTY 50 data, computes EMA slopes, breadth, and volatility
 * to classify the current market environment.
 */

export const REGIMES = {
    STRONG_RISK_ON: 'STRONG_RISK_ON',
    RISK_ON: 'RISK_ON',
    SELECTIVE_BULL: 'SELECTIVE_BULL',
    NEUTRAL: 'NEUTRAL',
    SELECTIVE_BEAR: 'SELECTIVE_BEAR',
    RISK_OFF: 'RISK_OFF'
};

export const regimeEngine = {

    /**
     * Fetch NIFTY 50 OHLCV from Supabase and classify the market regime.
     * This is the primary entry point called by the FusionWorker.
     * @param {Object} supabase - Supabase client instance
     * @returns {Object} { regime_state, nifty_trend_score, breadth_pcts, volatility_percentile }
     */
    async fetchAndClassify(supabase, { persist = true } = {}) {
        const { data } = await supabase.from('daily_ohlcv').select('date,close')
            .eq('symbol', '^NSEI').order('date', { ascending: false }).limit(300).throwOnError();
        const rows = data.filter(row => Number.isFinite(row.close) && row.close > 0);
        if (rows.length < 61) return null;
        const closes = rows.map(row => row.close).reverse();
        const ema20 = this._computeEMA(closes, 20);
        const ema50 = this._computeEMA(closes, 50);
        const slope = ema20 / this._computeEMA(closes.slice(0,-10), 20) - 1;
        const last = closes.at(-1);
        const trend = 50 + 15 * Math.sign(last - ema20) + 15 * Math.sign(last - ema50)
            + 10 * Math.sign(ema20 - ema50) + (Math.abs(slope) > 0.005 ? 10 * Math.sign(slope) : 0);
        const returns = closes.slice(1).map((close,i) => Math.log(close / closes[i]));
        const volatility = [];
        for (let i = 20; i <= returns.length; i++) {
            const window = returns.slice(i-20,i);
            const mean = window.reduce((sum,r) => sum+r,0) / 20;
            volatility.push(Math.sqrt(window.reduce((sum,r) => sum+(r-mean)**2,0) / 20));
        }
        const current = volatility.pop();
        const percentile = 100 * volatility.reduce((count,v) => count + (v < current ? 1 : v === current ? 0.5 : 0),0) / volatility.length;
        const regime = trend >= 75 ? 'RISK_ON' : trend <= 25 ? 'RISK_OFF' : 'NEUTRAL';
        const snapshot = {date: rows[0].date, regime_state: regime, nifty_trend_score: trend,
            volatility_percentile: percentile, breadth_above_50dma_pct: null, breadth_above_200dma_pct: null};
        if (persist) await supabase.from('market_regime').upsert(snapshot, {onConflict:'date'}).throwOnError();
        return snapshot;
    },

    /**
     * Classify regime from computed metrics.
     */
    _classifyFromMetrics(trendScore, breadth50, breadth200, volPercentile) {
        // STRONG_RISK_ON: Strong trend + wide breadth + low vol
        if (trendScore >= 85 && breadth50 >= 70 && volPercentile <= 30) {
            return REGIMES.STRONG_RISK_ON;
        }

        // RISK_ON: Good trend + decent breadth
        if (trendScore >= 70 && breadth50 >= 55) {
            return REGIMES.RISK_ON;
        }

        // SELECTIVE_BULL: Trend OK but breadth narrowing
        if (trendScore >= 60 && breadth50 >= 40) {
            return REGIMES.SELECTIVE_BULL;
        }

        // RISK_OFF: Weak trend + low breadth + high vol
        if (trendScore <= 30 && breadth50 <= 35 && volPercentile >= 70) {
            return REGIMES.RISK_OFF;
        }

        // SELECTIVE_BEAR: Weak trend
        if (trendScore <= 40 && breadth50 <= 45) {
            return REGIMES.SELECTIVE_BEAR;
        }

        return REGIMES.NEUTRAL;
    },

    /**
     * Simple EMA computation helper.
     */
    _computeEMA(prices, period) {
        if (!prices || prices.length < period) return null;
        const k = 2 / (period + 1);
        let ema = prices[0];
        for (let i = 1; i < prices.length; i++) {
            ema = (prices[i] - ema) * k + ema;
        }
        return ema;
    },

    /**
     * Legacy synchronous classifier (kept for backward compatibility).
     */
    classifyRegime(marketData) {
        const {
            vix = 15,
            breadthPercent = 60,
            sp500Trend = 'UP',
            atrExpansion = false
        } = marketData;

        if (vix >= 35 && atrExpansion) {
            return { regime: REGIMES.RISK_OFF, confidence: 90 };
        }
        if (vix >= 25 && sp500Trend === 'DOWN') {
            return { regime: REGIMES.SELECTIVE_BEAR, confidence: 85 };
        }
        if (breadthPercent >= 65 && sp500Trend === 'UP' && vix < 20) {
            return { regime: REGIMES.RISK_ON, confidence: 88 };
        }
        return { regime: REGIMES.NEUTRAL, confidence: 70 };
    }
};
