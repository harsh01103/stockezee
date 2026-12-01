import os
import gzip
import json
import time
import httpx
from datetime import datetime, timedelta, timezone
from pathlib import Path
from loguru import logger
from typing import Dict, Optional

class InstrumentResolver:
    URL = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz"
    CACHE_FILE = Path("runtime/NSE.json.gz")
    MAX_AGE_SEC = 86400  # 1 day

    def __init__(self):
        self.lookup_table: Dict[str, str] = {}
        self.reverse_lookup_table: Dict[str, dict] = {}
        self.expiries_by_underlying: Dict[str, set] = {}
        self.monthly_expiries = {}
        self.is_loaded = False

    async def ensure_loaded(self):
        if self.is_loaded:
            return

        self.CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        
        needs_download = True
        if self.CACHE_FILE.exists():
            age = time.time() - self.CACHE_FILE.stat().st_mtime
            if age < self.MAX_AGE_SEC:
                needs_download = False
                
        if needs_download:
            logger.info("Downloading Upstox NSE instruments...")
            try:
                async with httpx.AsyncClient() as client:
                    response = await client.get(self.URL, headers={'User-Agent': 'Mozilla/5.0'})
                    response.raise_for_status()
                    with open(self.CACHE_FILE, "wb") as f:
                        f.write(response.content)
                logger.info("Download complete.")
            except Exception as e:
                logger.error(f"Failed to download instruments: {e}")
                if not self.CACHE_FILE.exists():
                    raise RuntimeError("No instrument cache available.") from e
        
        self._build_lookup_table()
        self.is_loaded = True

    def _build_lookup_table(self):
        logger.info("Building instrument lookup table...")
        try:
            with gzip.open(self.CACHE_FILE, "rt", encoding="utf-8") as f:
                data = json.load(f)
                
            for item in data:
                if item.get("segment") == "NSE_FO" and item.get("instrument_type") in ("CE", "PE"):
                    underlying = item.get("underlying_symbol", "")
                    strike = float(item.get("strike_price", 0))
                    opt_type = item.get("instrument_type", "")
                    expiry_ms = item.get("expiry", 0)
                    
                    if not (underlying and strike and opt_type and expiry_ms):
                        continue
                        
                    # Convert ms to date string YYYY-MM-DD
                    expiry_date = datetime.fromtimestamp(expiry_ms / 1000.0, timezone(timedelta(hours=5, minutes=30))).date().isoformat()
                    weekly_flag = item.get("weekly")
                    if weekly_flag is False or (isinstance(weekly_flag, str) and weekly_flag.lower() == "false"):
                        self.monthly_expiries.setdefault(underlying, set()).add(expiry_date)
                    
                    key = f"{underlying}_{expiry_date}_{strike}_{opt_type}"
                    instrument_key = item.get("instrument_key", "")
                    self.lookup_table[key] = instrument_key
                    
                    self.reverse_lookup_table[instrument_key] = {
                        "underlying": underlying,
                        "expiry": expiry_date,
                        "strike": strike,
                        "option_type": opt_type
                    }
                    
                    if underlying not in self.expiries_by_underlying:
                        self.expiries_by_underlying[underlying] = set()
                    self.expiries_by_underlying[underlying].add(expiry_date)
                    
            logger.info(f"Loaded {len(self.lookup_table)} F&O instruments.")
        except Exception as e:
            logger.error(f"Failed to parse instruments: {e}")
            raise

    def subscription_keys(self, symbol, spot, day, each_side, min_monthly_days=30):
        """Select listed contracts around the live index, including the overnight and trend-call maturities."""
        today = day.isoformat()
        expiries = sorted(e for e in self.expiries_by_underlying.get(symbol, ()) if e >= today)
        if not expiries or spot <= 0:
            return set()
        selected = {expiries[0]}
        next_weekday = day + timedelta(days=1)
        while next_weekday.weekday() >= 5:
            next_weekday += timedelta(days=1)
        # Ensure at least one buffered expiry past the next trading session is subscribed (for expiry-day & overnight buffer)
        min_buffered = max(next_weekday, day + timedelta(days=2)).isoformat()
        buffered = next((e for e in expiries if e > min_buffered), None)
        if expiries[0] == today or expiries[0] <= min_buffered:
            if buffered:
                selected.add(buffered)
            elif len(expiries) > 1:
                selected.add(expiries[1])
        monthly = None
        if symbol == "NIFTY":
            earliest = (day + timedelta(days=min_monthly_days)).isoformat()
            tagged_monthly = {e for e in self.monthly_expiries.get(symbol, ()) if e >= earliest}
            monthly = min(tagged_monthly, default=None)
            if monthly is None:
                # Fallback when `weekly: False` is missing from upstream JSON: last expiry of each calendar month >= 20th day
                by_month = {}
                for e in expiries:
                    by_month.setdefault(e[:7], []).append(e)
                inferred = [max(group) for group in by_month.values() if int(max(group)[-2:]) >= 20 and max(group) >= earliest]
                monthly = min(inferred, default=None)
            if monthly:
                selected.add(monthly)
        step = 50 if symbol == "NIFTY" else 100
        atm = round(spot / step) * step
        keys = set()
        for expiry in selected:
            is_far_monthly = expiry == monthly and expiry != expiries[0]
            kinds = ("CE",) if is_far_monthly else ("CE", "PE")
            band = max(each_side, 12) if is_far_monthly else each_side
            for offset in range(-band, band + 1):
                strike = float(atm + offset * step)
                for kind in kinds:
                    key = self.lookup_table.get(f"{symbol}_{expiry}_{strike}_{kind}")
                    if key:
                        keys.add(key)
        return keys

    def resolve(self, underlying: str, nse_expiry: str, strike: float, opt_type: str) -> Optional[str]:
        """
        Resolve option to instrument_key.
        nse_expiry should be in 'dd-MMM-yyyy' format (e.g. '26-Jun-2024') or V3 'DD-MM-YYYY'
        """
        try:
            # Convert NSE expiry. Try new V3 format (DD-MM-YYYY) first
            try:
                dt = datetime.strptime(nse_expiry, "%d-%m-%Y")
            except ValueError:
                # Fallback to old format (DD-MMM-YYYY)
                dt = datetime.strptime(nse_expiry, "%d-%b-%Y")
            
            # Reject synthetic dates
            if dt.year < 2023 or dt.year > 2050:
                logger.warning(f"Rejecting synthetic date: {nse_expiry}")
                return None
                
            formatted_expiry = dt.strftime("%Y-%m-%d")
            
            key = f"{underlying}_{formatted_expiry}_{float(strike)}_{opt_type}"
            if key in self.lookup_table:
                return self.lookup_table[key]
                
            # Fallback to nearest expiry
            if underlying in self.expiries_by_underlying:
                available = sorted([datetime.strptime(e, "%Y-%m-%d") for e in self.expiries_by_underlying[underlying]])
                future = [e for e in available if e >= dt]
                if future:
                    nearest = future[0]
                    nearest_str = nearest.strftime("%Y-%m-%d")
                    fallback_key = f"{underlying}_{nearest_str}_{float(strike)}_{opt_type}"
                    if fallback_key in self.lookup_table:
                        logger.info(f"Fallback to nearest expiry: {formatted_expiry} -> {nearest_str}")
                        return self.lookup_table[fallback_key]
                        
            return None
        except Exception as e:
            logger.warning(f"Failed to resolve {underlying} {strike} {opt_type} {nse_expiry}: {e}")
            return None

    def resolve_from_key(self, instrument_key: str) -> Optional[dict]:
        """
        Reverse lookup: instrument_key -> dict(underlying, expiry, strike, option_type)
        """
        return self.reverse_lookup_table.get(instrument_key)
