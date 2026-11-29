"""Calendar return diagnostics for the daily-price studies, using the last full month.

From OPTIONS run python -m research.target_history. Model 1 needs recorded intraday
quotes. The high-reward series here is the calls component with the study's cash carry.
"""
from collections import defaultdict

import numpy as np

from research import capital_fit, etf_model, high_reward
from strategies import overnight_up, risk


def summarize(name, dates, returns, first, stop):
    monthly = defaultdict(lambda: 1.0)
    annual = defaultdict(lambda: 1.0)
    for day, rate in zip(dates, returns, strict=True):
        if first <= day < stop:
            monthly[day[:7]] *= 1 + rate
            annual[day[:4]] *= 1 + rate
    months = np.array(list(monthly.values())) - 1
    years = [value - 1 for year, value in annual.items() if year < stop[:4]]
    print(f"{name}: {len(months)} months, CAGR {(np.prod(1 + months) ** (12 / len(months)) - 1):.2%}, "
          f"worst month {months.min():.2%}, months >=2% {sum(months >= .02)}, "
          f">=3% {sum(months >= .03)}, full years >=10% {sum(y >= .10 for y in years)}/{len(years)}")


def overnight_returns(daily, max_lots, start):
    """Realize modelled whole-lot spread P&L on the exit date with the configured loss budgets."""
    cfg, limits = overnight_up.load_config(), risk.load_limits()
    capital = float(limits["capital"])
    pnl = defaultdict(float)
    month_pnl = defaultdict(float)
    legs = [(cfg["itm_strikes"], 1), (-cfg["sell_strikes_out"], -1)]
    for trade in capital_fit.structure_trades(capital_fit.frame(), legs, "open"):
        if trade["date"] < start:
            continue
        month = trade["date"][:7]
        room = capital * limits["max_loss_per_month_pct"] / 100 + month_pnl[month]
        budget = min(capital * limits["max_loss_per_trade_pct"] / 100, room)
        lots = max(0, min(max_lots, int(budget // trade["max_loss"])))
        value = lots * trade["pnl"]
        pnl[trade["exit_date"]] += value
        month_pnl[trade["exit_date"][:7]] += value
    equity = capital
    returns = []
    for day in daily:
        returns.append(pnl[day] / equity)
        equity += pnl[day]
    return returns


def main():
    frame = etf_model.load()
    dates = frame["date"].to_list()
    stop = dates[-1][:7] + "-01"
    start = "2018-01-01"
    closes = frame["close"].to_numpy()
    for period in (50, 100, 150, 200):
        weights = (closes > frame["close"].rolling_mean(period).to_numpy()).astype(float)
        _, returns, _, _ = etf_model.run(frame, weights, 0.0008)
        summarize(f"Index MA{period}", dates, returns, start, stop)
    for lots in (1, 3):
        returns = overnight_returns(dates, lots, start)
        summarize(f"Overnight up to {lots} lots", dates, returns, start, stop)
    for position_budget, month_stop in ((.15, .10), (.20, .15)):
        curve = high_reward.simulate("call", itm=10, risk_per_position=position_budget, month_stop=month_stop, max_lots=15)
        call_dates, equity = zip(*curve)
        values = np.array(equity)
        summarize(f"Monthly calls {position_budget:.0%}/{month_stop:.0%}", call_dates[1:],
                  values[1:] / values[:-1] - 1, start, stop)


if __name__ == "__main__":
    main()
