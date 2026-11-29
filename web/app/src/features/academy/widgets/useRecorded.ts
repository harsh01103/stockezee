/**
 * Fetches the Demo Lab's multi-day recordings on demand. The bundled day is always available, so
 * every tool works offline; extra days are only downloaded when a visitor asks for them.
 */
import { useCallback, useEffect, useState } from 'react';
import { BUNDLED_DAY, isDayFile, isManifest, manifestBytes, parseDay, type DemoManifest, type RecordedDay } from '../lib/recorded';

type Und = 'NIFTY' | 'BANKNIFTY';
const base = () => `${import.meta.env.BASE_URL ?? '/'}demo-data/`;

let manifestPromise: Promise<DemoManifest | null> | null = null;
const dayCache = new Map<string, Promise<RecordedDay | null>>();

export function fetchManifest(): Promise<DemoManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch(`${base()}manifest.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => (isManifest(j) ? j : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function fetchDay(und: Und, date: string): Promise<RecordedDay | null> {
  const key = `${und}/${date}`;
  let p = dayCache.get(key);
  if (!p) {
    p = fetch(`${base()}${und}/${date}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => (isDayFile(j) ? parseDay(j) : null))
      .catch(() => null);
    dayCache.set(key, p);
  }
  return p;
}

export type LoadState = 'bundled' | 'loading' | 'loaded' | 'error';

/** The list of available days and a way to load all of them for one index. */
export function useRecordedDays(und: Und = 'NIFTY') {
  const [manifest, setManifest] = useState<DemoManifest | null>(null);
  const [days, setDays] = useState<RecordedDay[]>([BUNDLED_DAY]);
  const [state, setState] = useState<LoadState>('bundled');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let live = true;
    fetchManifest().then((m) => live && setManifest(m));
    return () => {
      live = false;
    };
  }, []);

  const dates = manifest ? manifest.days.filter((d) => d.underlyings.includes(und)).map((d) => d.date) : [];
  const bytes = manifest ? manifestBytes(manifest, und) : 0;

  const loadAll = useCallback(async () => {
    if (!dates.length) return;
    setState('loading');
    setProgress(0);
    const out: RecordedDay[] = [];
    let done = 0;
    const queue = [...dates];
    const worker = async () => {
      while (queue.length) {
        const d = queue.shift()!;
        const day = await fetchDay(und, d);
        if (day) out.push(day);
        done++;
        setProgress(done / dates.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (!out.length) {
      setState('error');
      return;
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    // Prefer the exporter's copy of a date over the bundled one (real index ticks, bid/ask).
    if (!out.some((d) => d.date === BUNDLED_DAY.date) && und === 'NIFTY') out.push(BUNDLED_DAY);
    out.sort((a, b) => a.date.localeCompare(b.date));
    setDays(out);
    setState('loaded');
  }, [dates.join(','), und]); // eslint-disable-line react-hooks/exhaustive-deps

  return { manifest, dates, bytes, days, state, progress, loadAll };
}

/** Loads one specific day (or the bundled day when `date` is null). */
export function useRecordedDay(und: Und, date: string | null) {
  const [loaded, setLoaded] = useState<{ key: string; day: RecordedDay | null } | null>(null);
  const key = date ? `${und}/${date}` : null;
  useEffect(() => {
    if (!key || !date) return;
    let live = true;
    fetchDay(und, date).then((d) => {
      if (live) setLoaded({ key, day: d });
    });
    return () => {
      live = false;
    };
  }, [und, date, key]);
  const ready = key != null && loaded?.key === key;
  return { day: ready && loaded?.day ? loaded.day : BUNDLED_DAY, loading: key != null && !ready };
}

export const mb = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;
