import { BUNDLED_DAY, type RecordedDay } from '../lib/recorded';
import { Slider } from './Bits';
import { useRecordedDays } from './useRecorded';

/** Picks a recorded day (bundled or from the Demo Lab manifest) and a minute within it. */
export function DayMinutePicker({ und, date, setDate, minute, setMinute, day }: { und: 'NIFTY' | 'BANKNIFTY'; date: string | null; setDate: (d: string | null) => void; minute: number; setMinute: (m: number) => void; day: RecordedDay }) {
  const { dates } = useRecordedDays(und);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="flex items-center gap-3 text-xs text-white/60">
        <span className="w-32 shrink-0">Recorded day</span>
        <select value={date ?? ''} onChange={(e) => { setDate(e.target.value || null); setMinute(60); }} className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1 text-white" aria-label="Recorded day">
          {und === 'NIFTY' && <option value="">{BUNDLED_DAY.date} (bundled)</option>}
          {dates.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <Slider label={`Time ${day.times[Math.min(minute, day.times.length - 1)] ?? ''}`} value={Math.min(minute, day.times.length - 1)} min={0} max={Math.max(0, day.times.length - 1)} step={1} onChange={setMinute} fmt={(v) => day.times[v] ?? ''} />
    </div>
  );
}
