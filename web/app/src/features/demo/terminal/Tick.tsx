import { useEffect, useRef, useState } from 'react';

/** Renders a number that flashes green/red when it ticks up/down, like a broker watchlist. */
export function Tick({ value, digits = 2, className = '', prefix = '', testId }: { value: number | null | undefined; digits?: number; className?: string; prefix?: string; testId?: string }) {
  const prev = useRef(value);
  const [dir, setDir] = useState<'up' | 'down' | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (value != null && prev.current != null && value !== prev.current) {
      setDir(value > prev.current ? 'up' : 'down');
      setN((k) => k + 1);
    }
    prev.current = value;
  }, [value]);
  return (
    <span key={n} className={`num rounded-[3px] ${dir === 'up' ? 'tick-up' : dir === 'down' ? 'tick-down' : ''} ${className}`} data-testid={testId}>
      {value == null ? '–' : `${prefix}${value.toFixed(digits)}`}
    </span>
  );
}
