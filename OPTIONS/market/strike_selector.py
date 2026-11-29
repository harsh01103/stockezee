import time
import asyncio
from datetime import datetime, timedelta
from loguru import logger
from typing import List, Dict, Any, Tuple

from market.nse_client import NSEClient

import os as _os

# Strikes followed either side of the money. 12 covers calls 10 strikes in the money (was 7 until 13 Nov 2026).
STRIKES_EACH_SIDE = int(_os.environ.get("STRIKES_EACH_SIDE", "12"))

def _days_until(expiry_text):
    """Calendar days from today to an NSE expiry string, or None if it cannot be read."""
    for fmt in ("%d-%m-%Y", "%d-%b-%Y"):
        try:
            return (datetime.strptime(str(expiry_text), fmt).date() - datetime.now().date()).days
        except ValueError:
            continue
    return None


def _is_today(expiry_text):
    """True when an NSE expiry string ('26-Jun-2024' or '26-06-2024') is today's date."""
    for fmt in ("%d-%m-%Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(str(expiry_text), fmt).date() == datetime.now().date()
        except ValueError:
            continue
    return False


class StrikeSelector:
    def __init__(self, nse_client: NSEClient):
        self.nse_client = nse_client
        self.universe: Dict[str, List[Dict[str, Any]]] = {
            "NIFTY": [],
            "BANKNIFTY": []
        }
        self.last_update = 0.0

    async def _get_atm_and_strikes(self, symbol: str) -> List[Dict[str, Any]]:
        """
        Parses the NSE option chain, finds the nearest weekly expiry,
        determines ATM, and returns ATM ±7 strikes data.
        """
        data = await self.nse_client.get_option_chain(symbol)
        if not data or "records" not in data or "data" not in data["records"]:
            if self.universe[symbol]:
                return self.universe[symbol] # return stale if fail
            else:
                logger.warning(f"NSE cache empty. Generating fallback universe for {symbol}.")
                return self.generate_fallback_universe(symbol)

        records = data["records"]
        underlying_val = records.get("underlyingValue")
        if not underlying_val:
            if self.universe[symbol]:
                return self.universe[symbol]
            else:
                return self.generate_fallback_universe(symbol)

        # Find nearest expiry
        expiry_dates = records.get("expiryDates", [])
        if not expiry_dates:
            return self.universe[symbol]
            
        current_expiry = expiry_dates[0]
        
        # Filter for current expiry
        options_data = [d for d in records["data"] if d.get("expiryDate", current_expiry) == current_expiry]
        if not options_data:
            return self.universe[symbol]
            
        # Find ATM strike
        strikes = sorted(list(set([d["strikePrice"] for d in options_data])))
        atm_strike = min(strikes, key=lambda x: abs(x - underlying_val))
        
        # Find ATM index
        try:
            atm_index = strikes.index(atm_strike)
        except ValueError:
            return self.universe[symbol]
            
        # ATM +/- STRIKES_EACH_SIDE strikes
        start_idx = max(0, atm_index - STRIKES_EACH_SIDE)
        end_idx = min(len(strikes), atm_index + STRIKES_EACH_SIDE + 1)
        selected_strikes = set(strikes[start_idx:end_idx])
        
        selected_data = [d for d in options_data if d["strikePrice"] in selected_strikes]
        # The high-reward model holds calls on the first expiry at least 30 days away: follow it too.
        far = next((e for e in expiry_dates[1:] if _days_until(e) is not None and _days_until(e) >= 30), None)
        if far:
            selected_data += [d for d in records["data"] if d.get("expiryDate") == far and d["strikePrice"] in selected_strikes]
        # On expiry day the current contracts die at the close. Follow the next expiry as well, so
        # a position opened that afternoon can still be priced the next morning.
        if len(expiry_dates) > 1 and _is_today(current_expiry):
            nxt = expiry_dates[1]
            selected_data += [d for d in records["data"] if d.get("expiryDate") == nxt and d["strikePrice"] in selected_strikes]
        return selected_data

    def generate_fallback_universe(self, symbol: str, spot: float = None) -> List[Dict[str, Any]]:
        """Generates a static ATM ±7 universe if NSE API is completely down on cold start."""
        if spot is None:
            spot = 23800.0 if symbol == "NIFTY" else 58100.0
            
        step = 50.0 if symbol == "NIFTY" else 100.0
        
        # Round spot to nearest step
        atm_strike = round(spot / step) * step
        
        # Find next Thursday
        today = datetime.now()
        days_ahead = 3 - today.weekday()
        if days_ahead < 0: # Target day already happened this week
            days_ahead += 7
        next_thursday = today + timedelta(days=days_ahead)
        expiry_str = next_thursday.strftime("%d-%b-%Y")
        
        strikes = [atm_strike + (i * step) for i in range(-STRIKES_EACH_SIDE, STRIKES_EACH_SIDE + 1)]
        
        fallback_data = []
        for strike in strikes:
            fallback_data.append({
                "strikePrice": strike,
                "expiryDate": expiry_str,
                "underlying": symbol,
                "optionType": "CE",
                "source": "fallback"
            })
            fallback_data.append({
                "strikePrice": strike,
                "expiryDate": expiry_str,
                "underlying": symbol,
                "optionType": "PE",
                "source": "fallback"
            })
            
        if not fallback_data:
            raise ValueError(f"Failed to generate fallback universe for {symbol}")
            
        return fallback_data

    async def update_universe(self):
        """Update the strike universe for both NIFTY and BANKNIFTY."""
        now = time.time()
        # Refresh every 60 seconds
        if now - self.last_update < 60:
            return
            
        logger.info("Updating dynamic strike universe...")
        
        nifty_strikes = await self._get_atm_and_strikes("NIFTY")
        banknifty_strikes = await self._get_atm_and_strikes("BANKNIFTY")
        
        self.universe["NIFTY"] = nifty_strikes
        self.universe["BANKNIFTY"] = banknifty_strikes
        self.last_update = time.time()
        
        logger.debug(f"Universe updated: {len(nifty_strikes)} NIFTY strikes, {len(banknifty_strikes)} BANKNIFTY strikes")

    def get_selected_strikes(self, symbol: str) -> List[Dict[str, Any]]:
        return self.universe.get(symbol, [])
