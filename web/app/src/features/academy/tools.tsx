import type { ReactNode } from 'react';
import type { Ctx } from './types';
import { ArbitrageChecker, ConversionCalc } from './widgets/Arbitrage';
import { BinomialTree } from './widgets/BinomialTree';
import { CandleBuilderPro, PatternExplorer, PatternStats, SpotThePattern, WesternTools } from './widgets/CandleTools';
import { CoveredCallCalc, RollSimulator } from './widgets/CoveredCall';
import { HedgeCalculator } from './widgets/Hedging';
import { MonteCarloSim } from './widgets/MonteCarlo';
import { ScenarioGrid } from './widgets/Scenario';
import { StrategyBuilder } from './widgets/StrategyBuilder';
import { SkewViewer, VixCalc, VolCone } from './widgets/Volatility';
import { FairValueCalc, IvSolver, ProbabilityCalc } from './widgets/Misc';

export interface Tool {
  id: string;
  name: string;
  blurb: string;
  /** Lesson that teaches with this tool. */
  lesson: string;
  render: (ctx: Ctx) => ReactNode;
}

/** Every interactive tool, also reachable from the Toolbox page. */
export const TOOLS: Tool[] = [
  { id: 'strategy-builder', name: 'Strategy builder', blurb: 'Any multi-leg position: payoff, P&L over time, Greeks, breakevens, probability of profit.', lesson: 'builder', render: () => <StrategyBuilder /> },
  { id: 'binomial-tree', name: 'Binomial tree', blurb: 'Watch a price being built step by step, European or American.', lesson: 'binomial', render: () => <BinomialTree /> },
  { id: 'covered-call', name: 'Covered-call calculator', blurb: 'Return if called, if unchanged, breakeven and protection.', lesson: 'covered-call-returns', render: () => <CoveredCallCalc /> },
  { id: 'roll-simulator', name: 'Roll simulator', blurb: 'Roll a covered call up, down or out and see the new picture.', lesson: 'covered-call-rolling', render: () => <RollSimulator /> },
  { id: 'arbitrage-checker', name: 'Arbitrage checker', blurb: 'Parity, conversions, reversals and boxes on recorded NIFTY chains.', lesson: 'parity-checker', render: () => <ArbitrageChecker /> },
  { id: 'conversion-calc', name: 'Conversion / reversal calculator', blurb: 'Lock-in value, carry and profit per unit.', lesson: 'conversions-reversals', render: () => <ConversionCalc /> },
  { id: 'vol-cone', name: 'Volatility cone', blurb: 'Realised volatility ranges from recorded data versus today\'s IV.', lesson: 'vol-cone', render: () => <VolCone /> },
  { id: 'skew-viewer', name: 'Skew viewer', blurb: 'The IV smile at any recorded minute.', lesson: 'skew-term', render: () => <SkewViewer /> },
  { id: 'vix', name: 'India VIX translator', blurb: 'Turn a VIX reading into daily and weekly ranges.', lesson: 'india-vix', render: () => <VixCalc /> },
  { id: 'scenario-grid', name: 'Scenario grid', blurb: 'P&L across index level × volatility × days.', lesson: 'scenario-analysis', render: () => <ScenarioGrid /> },
  { id: 'monte-carlo', name: 'Monte Carlo simulator', blurb: 'Thousands of simulated paths and the strategy\'s P&L distribution.', lesson: 'monte-carlo', render: () => <MonteCarloSim /> },
  { id: 'hedge-calculator', name: 'Portfolio hedging (beta)', blurb: 'How many NIFTY lots hedge your portfolio, and what it costs.', lesson: 'beta-hedging', render: () => <HedgeCalculator /> },
  { id: 'probability', name: 'Probability calculator', blurb: 'Chance of finishing above, below or touching a level.', lesson: 'probability', render: () => <ProbabilityCalc /> },
  { id: 'iv-solver', name: 'Implied volatility solver', blurb: 'Back out IV from any option price.', lesson: 'black-scholes', render: () => <IvSolver /> },
  { id: 'fair-value', name: 'Futures fair value', blurb: 'Cost of carry and basis.', lesson: 'futures-basics', render: () => <FairValueCalc /> },
  { id: 'candle-builder', name: 'Candle builder', blurb: 'Build up to three candles after any trend and see what they are called.', lesson: 'cs-construction', render: () => <CandleBuilderPro /> },
  { id: 'pattern-explorer', name: 'Pattern explorer', blurb: 'Every candlestick pattern, illustrated, with recorded examples.', lesson: 'cs-lab', render: (ctx) => <PatternExplorer onJump={ctx.jumpTo} /> },
  { id: 'spot-pattern', name: 'Spot the pattern', blurb: 'Drills on real recorded NIFTY candles.', lesson: 'cs-lab', render: () => <SpotThePattern /> },
  { id: 'pattern-stats', name: 'Pattern statistics', blurb: 'How often each pattern followed through on recorded days, with honest sample sizes.', lesson: 'cs-lab', render: () => <PatternStats /> },
  { id: 'western-tools', name: 'Candles + Western tools', blurb: 'Moving averages, retracements, RSI, stochastics and MACD on recorded candles.', lesson: 'cs-western', render: () => <WesternTools /> },
];
