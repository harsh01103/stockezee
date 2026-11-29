/**
 * One constructed OHLC sequence per candlestick pattern. The Academy draws these as illustrations,
 * and the candle tests run the detector on them, so every picture is guaranteed to be recognised.
 */
import type { Candle, CandleSignalId } from '@/features/demo/lib/candles';

export type Row = [open: number, high: number, low: number, close: number];

export const toCandles = (rows: Row[]): Candle[] => rows.map(([open, high, low, close], i) => ({ i, label: `t${i}`, open, high, low, close }));

/** Five black candles stepping down 10 points: body 8, range 12. Last: o160 h162 l150 c152. */
export const DOWN: Row[] = [0, 1, 2, 3, 4].map((k) => { const o = 200 - 10 * k; return [o, o + 2, o - 10, o - 8]; });
/** Five white candles stepping up 10 points: body 8, range 12. Last: o140 h150 l138 c148. */
export const UP: Row[] = [0, 1, 2, 3, 4].map((k) => { const o = 100 + 10 * k; return [o, o + 10, o - 2, o + 8]; });
/** Sideways candles with range 4 (no trend). */
export const FLAT: Row[] = [[100, 102, 98, 101], [101, 103, 99, 100], [100, 102, 98, 101], [101, 103, 99, 100], [100, 102, 98, 101], [101, 103, 99, 100]];

const wave = (vals: number[]): Row[] => vals.map((v) => [v - 0.5, v + 1, v - 1, v + 0.5]);

/** The pattern always completes on the last candle of its sequence. */
export const EXAMPLES: Record<CandleSignalId, Row[]> = {
  hammer: [...DOWN, [148, 151.5, 136, 151]],
  hanging_man: [...UP, [150, 153.5, 138, 153]],
  shooting_star: [...UP, [152, 164, 148.5, 149]],
  inverted_hammer: [...DOWN, [149, 164, 148.5, 152]],
  bullish_engulfing: [...DOWN, [150, 164, 149, 163]],
  bearish_engulfing: [...UP, [150, 151, 136, 137]],
  dark_cloud_cover: [...UP, [150, 151, 141, 142]],
  piercing: [...DOWN, [150, 159, 149, 158]],
  morning_star: [...DOWN, [148, 149, 146, 147], [149, 159, 148, 158]],
  evening_star: [...UP, [152, 154, 151, 153], [151, 152, 141, 142]],
  morning_doji_star: [...DOWN, [148, 149.5, 146.5, 148.1], [149, 159, 148, 158]],
  evening_doji_star: [...UP, [152, 153.5, 149, 152.1], [151, 152, 141, 142]],
  abandoned_baby_bull: [...DOWN, [146, 147, 145, 146.1], [149, 159, 148, 158]],
  abandoned_baby_bear: [...UP, [153, 154, 151, 153.1], [150, 150.5, 141, 142]],
  doji_star_bull: [...DOWN, [150, 151, 149, 150.1]],
  doji_star_bear: [...UP, [150, 151, 149, 150.1]],
  bullish_harami: [...DOWN, [154, 157, 153, 156]],
  bearish_harami: [...UP, [145, 146, 142, 143]],
  bullish_harami_cross: [...DOWN, [155, 157, 154, 155.1]],
  bearish_harami_cross: [...UP, [144, 145.5, 143, 144.1]],
  tweezers_top: [...UP, [148, 150.2, 143, 144]],
  tweezers_bottom: [...DOWN, [152, 157, 150.3, 156]],
  belt_hold_bull: [...DOWN, [150, 163, 150, 162]],
  belt_hold_bear: [...UP, [150, 150, 137, 138]],
  upside_gap_two_crows: [...UP, [154, 155, 150, 151], [156, 157, 149, 149.5]],
  three_black_crows: [...UP, [149, 150, 138.5, 139], [141, 142, 130.5, 131], [133, 134, 122.5, 123]],
  three_white_soldiers: [...DOWN, [151, 161.5, 150.5, 161], [159, 169.5, 158.5, 169], [167, 177.5, 166.5, 177]],
  advance_block: [...UP, [149, 162, 148.5, 161], [158, 168, 157.5, 166], [164, 173, 163.5, 169]],
  stalled: [...UP, [149, 159.5, 148.5, 159], [157, 167.5, 156.5, 167], [167, 170, 166.5, 169]],
  counterattack_bull: [...DOWN, [140, 152.5, 139.5, 152]],
  counterattack_bear: [...UP, [158, 158.5, 147.5, 148]],
  separating_lines_bull: [...UP, [150, 151, 141, 142], [150.5, 161, 150, 160]],
  separating_lines_bear: [...DOWN, [150, 159, 149, 158], [150, 150.5, 140, 141]],
  rising_window: [...FLAT.slice(0, 3), [100, 110, 98, 108], [113, 120, 112, 118]],
  falling_window: [...FLAT.slice(0, 3), [118, 120, 108, 110], [105, 106, 98, 100]],
  upside_gap_tasuki: [...UP, [152, 161, 151, 160], [158, 158.5, 150.2, 150.5]],
  downside_gap_tasuki: [...DOWN, [148, 149, 139, 140], [142, 149.8, 141.5, 149.5]],
  side_by_side_white_up: [...UP, [153, 161, 152, 160], [153.5, 161.5, 152.5, 160.5]],
  side_by_side_white_down: [...DOWN, [140, 147, 139, 146], [140.5, 147.5, 139.5, 146.5]],
  rising_three_methods: [...UP, [149, 166, 148.5, 165], [164, 165, 160, 161], [161, 162, 157, 158], [158, 159, 155, 156], [157, 171, 156.5, 170]],
  falling_three_methods: [...DOWN, [151, 151.5, 134, 135], [136, 140, 135, 139], [139, 143, 138, 142], [142, 145, 141, 144], [143, 143.5, 129, 130]],
  doji: [...FLAT, [100, 101.5, 99, 100.1]],
  long_legged_doji: [...FLAT, [101.5, 110, 97, 101.6]],
  rickshaw_man: [...FLAT, [103.4, 110, 97, 103.6]],
  gravestone_doji: [...FLAT, [100, 110, 99.95, 100.05]],
  dragonfly_doji: [...FLAT, [110, 110.05, 100, 109.95]],
  northern_doji: [...UP, [149, 151, 147, 149.1]],
  southern_doji: [...DOWN, [151, 153, 149, 151.1]],
  tri_star_bull: [...DOWN, [150, 151, 149, 150.1], [146, 147, 145, 146.1], [149, 150, 148, 149.1]],
  tri_star_bear: [...UP, [149, 150, 148, 149.1], [153, 154, 152, 153.1], [150, 151, 149, 150.1]],
  tower_top: [...UP, [149, 166, 148.5, 165], [165, 167, 163, 166], [166, 168, 164, 165], [165, 165.5, 151, 152]],
  tower_bottom: [...DOWN, [151, 151.5, 134, 135], [135, 137, 133, 136], [136, 138, 134, 135], [135, 149, 134.5, 148]],
  dumpling_top: [...wave([100, 104, 107, 109, 110, 110.5, 110, 109, 107, 104, 101, 99]), [96, 97, 94, 95]],
  fry_pan_bottom: [...wave([110, 106, 103, 101, 100, 99.5, 100, 101, 103, 106, 109, 111]), [114, 116, 113, 115]],
  high_price_gapping_play: [...UP, [148, 150, 147, 149], [149, 150.5, 147.5, 148], [148, 150, 147, 149], [149, 150.4, 147.6, 148.5], [152, 157, 151.5, 156]],
  low_price_gapping_play: [...DOWN, [152, 153, 150.5, 151], [151, 152.5, 150, 152], [152, 153, 150.5, 151], [151, 152.6, 150.2, 151.5], [148, 149, 143, 144]],
  three_mountains: wave([100, 103, 106, 109, 112, 109, 106, 104, 106, 109, 112, 109, 106, 104, 106, 109, 112, 109, 106, 103, 100]),
  three_rivers: wave([120, 117, 114, 111, 108, 111, 114, 116, 114, 111, 108, 111, 114, 116, 114, 111, 108, 111, 114, 117]),
};
