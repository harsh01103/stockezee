import { useEffect, useState } from 'react';
import axios from 'axios';
import { ListingSearch } from './ListingSearch';

interface Study {
  ticker: string;
  through?: string;
  source?: string;
  historical?: boolean;
  count: number;
  evidence: string[];
  signal: { action: 'BUY' | 'SELL' } | null;
}

export function IntradayStockSearch({ scanTime }: { scanTime?: string | null }) {
  const [input, setInput] = useState('');
  const [ticker, setTicker] = useState('');
  const [study, setStudy] = useState<Study | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setStudy(null);
    setError('');
    if (!ticker) return;
    const request = new AbortController();
    axios.get<Study>('/api/research/dynamic-live/' + encodeURIComponent(ticker), { signal: request.signal, timeout: 25000 })
      .then(({ data }) => { if (!request.signal.aborted) setStudy(data); })
      .catch(err => { if (!request.signal.aborted) setError(err.response?.data?.error || 'Candle research unavailable'); });
    return () => request.abort();
  }, [ticker, scanTime]);

  return <section className="space-y-2 rounded-xl border border-slate-800 p-4 text-sm text-slate-300">
    <h3 className="font-semibold text-white">Research an NSE or BSE stock</h3>
    <ListingSearch value={input} label="Search NSE and BSE shares for intraday technical analysis"
      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
      onChange={value => { setInput(value); setTicker(''); }} onSelect={setTicker} />
    <div aria-live="polite">
      {error && <p>{error}</p>}
      {ticker && !study && !error && <p>Reading minute candles for {ticker}…</p>}
      {study && <><strong>{study.ticker} · {study.count < 15 ? 'Insufficient candles' : study.signal
        ? (study.signal.action === 'BUY' ? 'Bullish breakout' : 'Bearish breakdown') : 'No confirmed setup'}</strong>
        {study.through && <p className="text-xs text-slate-400">{study.historical && 'Historical review · '}{study.source} · Candles through {new Date(study.through).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>}
        <ul className="mt-1 list-inside list-disc">{study.evidence.map(line => <li key={line}>{line}</li>)}</ul>
      </>}
    </div>
  </section>;
}
