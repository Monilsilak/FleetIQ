import { useMemo } from 'react';

const HOURS = 48;

/**
 * 48h availability / turnaround timeline. Solid bar = trip, hatched tail = cleaning/inspection buffer.
 * `bookings` come from /fleet/analytics/overview (populated vehicle).
 */
export default function AvailabilityTimeline({ bookings = [] }) {
  const { rows, ticks, now } = useMemo(() => {
    const now = Date.now();
    const end = now + HOURS * 3600000;
    const pos = (t) => Math.min(100, Math.max(0, ((t - now) / (end - now)) * 100));
    const map = new Map();
    for (const b of bookings) {
      const key = b.vehicle?._id || 'x';
      if (!map.has(key)) map.set(key, { name: `${b.vehicle?.make} ${b.vehicle?.model}`, plate: b.vehicle?.plateNumber, items: [] });
      const s = new Date(b.startAt).getTime();
      const e = new Date(b.endAt).getTime();
      const bu = new Date(b.blockedUntil).getTime();
      map.get(key).items.push({
        id: b._id, ref: b.reference, status: b.status,
        left: pos(s), trip: Math.max(0.8, pos(e) - pos(s)), buffer: Math.max(0, pos(bu) - pos(e)),
      });
    }
    const ticks = Array.from({ length: 9 }, (_, i) => ({ left: (i / 8) * 100, label: i === 0 ? 'now' : `+${(i * HOURS) / 8}h` }));
    return { rows: [...map.values()], ticks, now };
  }, [bookings]);

  if (!rows.length) return <div className="p-6 text-center text-sm text-slate-500">No bookings in the next 48 hours.</div>;

  return (
    <div className="space-y-2" data-now={now}>
      <div className="relative ml-36 h-4 text-[10px] text-slate-500">
        {ticks.map((t) => <span key={t.left} className="absolute -translate-x-1/2" style={{ left: `${t.left}%` }}>{t.label}</span>)}
      </div>
      {rows.map((r) => (
        <div key={r.plate} className="flex items-center gap-2">
          <div className="w-34 w-[8.5rem] shrink-0 truncate text-xs"><div className="font-semibold">{r.name}</div><div className="text-slate-500">{r.plate}</div></div>
          <div className="relative h-7 flex-1 rounded-lg bg-slate-100 dark:bg-ink-900">
            {r.items.map((i) => (
              <div key={i.id} className="absolute top-0 flex h-full" style={{ left: `${i.left}%`, width: `${i.trip + i.buffer}%` }} title={`${i.ref} (${i.status})`}>
                <div className={`h-full rounded-l-lg ${i.status === 'active' ? 'bg-volt-500' : 'bg-sky-500'}`} style={{ width: `${(i.trip / (i.trip + i.buffer || 1)) * 100}%` }} />
                {i.buffer > 0 && (
                  <div className="h-full flex-1 rounded-r-lg opacity-70" style={{ background: 'repeating-linear-gradient(45deg,#94a3b8 0 4px,transparent 4px 8px)' }} />
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="ml-36 flex gap-4 pt-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded bg-volt-500" />Active</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded bg-sky-500" />Confirmed</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded" style={{ background: 'repeating-linear-gradient(45deg,#94a3b8 0 2px,transparent 2px 4px)' }} />Turnaround buffer</span>
      </div>
    </div>
  );
}
