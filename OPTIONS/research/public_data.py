"""Public index history for long-run checks (Yahoo Finance chart endpoint, no account needed).

Daily bars: NIFTY 50, NIFTY Bank, India VIX, as far back as the source has them.
5-minute bars: the last 60 days (the most the source gives).

Saved to OPTIONS/data/public/<name>_<interval>.parquet. Times are IST.

Usage: python -m research.public_data
"""
import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import polars as pl

OUT = Path(__file__).resolve().parent.parent / "data" / "public"
SYMBOLS = {"nifty": "^NSEI", "banknifty": "^NSEBANK", "vix": "^INDIAVIX"}
IST = timezone(timedelta(hours=5, minutes=30))


def fetch(symbol, interval, span):
    window = f"period1=946684800&period2={int(datetime.now().timestamp())}" if span == "max" else f"range={span}"
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}"
           f"?{window}&interval={interval}&includePrePost=false")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read())["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    df = pl.DataFrame({"ts": res["timestamp"], "open": q["open"], "high": q["high"], "low": q["low"], "close": q["close"]},
                      schema_overrides={c: pl.Float64 for c in ("open", "high", "low", "close")}).drop_nulls()
    when = [datetime.fromtimestamp(t, IST) for t in df["ts"].to_list()]
    return df.with_columns(pl.Series("date", [w.strftime("%Y-%m-%d") for w in when]),
                           pl.Series("minute", [w.hour * 60 + w.minute for w in when])).filter(pl.col("close") > 0)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, symbol in SYMBOLS.items():
        for interval, span in (("1d", "max"), ("5m", "60d")):
            if name == "vix" and interval == "5m":
                continue
            df = fetch(symbol, interval, span)
            if interval == "1d":
                df = df.unique(subset="date", keep="last").sort("date")
            df.write_parquet(OUT / f"{name}_{interval}.parquet")
            print(name, interval, df.height, df["date"].min(), df["date"].max(), flush=True)


if __name__ == "__main__":
    main()
