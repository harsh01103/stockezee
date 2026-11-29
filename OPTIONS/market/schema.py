from pydantic import BaseModel
from typing import Optional

class MarketTick(BaseModel):
    timestamp: float
    exchange_timestamp: float
    underlying: str
    expiry: str
    strike: float
    option_type: str  # CE or PE
    spot: float
    ltp: float
    bid: float
    ask: float
    volume: int
    oi: int
    obi: float = 0.0  # Order Book Imbalance (Level 5)
    source: str       # e.g., 'upstox'
    source_type: str = "REAL" # REAL, CACHE, MOCK
    latency_ms: float
    record_id: str
    oi_stale: bool = False
    feed_type: str = "UNKNOWN"
    missing_fields: list[str] = []
    # Order book and trade detail from the full feed (0 when the feed did not send it)
    ltq: float = 0.0        # last traded quantity
    atp: float = 0.0        # average traded price of the day (VWAP)
    iv: float = 0.0         # implied volatility from the exchange feed
    tbq: float = 0.0        # total quantity on the bid side of the whole book
    tsq: float = 0.0        # total quantity on the ask side of the whole book
    delta: float = 0.0
    gamma: float = 0.0
    theta: float = 0.0
    vega: float = 0.0
    bid_p1: float = 0.0
    bid_q1: float = 0.0
    ask_p1: float = 0.0
    ask_q1: float = 0.0
    bid_p2: float = 0.0
    bid_q2: float = 0.0
    ask_p2: float = 0.0
    ask_q2: float = 0.0
    bid_p3: float = 0.0
    bid_q3: float = 0.0
    ask_p3: float = 0.0
    ask_q3: float = 0.0
    bid_p4: float = 0.0
    bid_q4: float = 0.0
    ask_p4: float = 0.0
    ask_q4: float = 0.0
    bid_p5: float = 0.0
    bid_q5: float = 0.0
    ask_p5: float = 0.0
    ask_q5: float = 0.0
    depth_levels: int = 0   # how many book levels the feed sent (5 on the standard feed)


DEPTH_LEVELS = 5
BOOK_FIELDS = (["ltq", "atp", "iv", "tbq", "tsq", "delta", "gamma", "theta", "vega", "depth_levels"]
               + [f"{side}_{kind}{i}" for i in range(1, DEPTH_LEVELS + 1) for side in ("bid", "ask") for kind in ("p", "q")])
