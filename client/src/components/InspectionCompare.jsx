import { useGetInspectionsQuery, useAcknowledgeInspectionMutation } from '../app/apiSlice.js';
import { useSelector } from 'react-redux';
import { Gauge, Fuel, BatteryCharging, AlertOctagon, CheckCircle2 } from 'lucide-react';
import { Spinner, ErrorBox, Badge } from './ui.jsx';
import { fmtDateTime, fmtINR, titleCase } from '../utils/format.js';

const Level = ({ log }) =>
  log.batteryPercent != null
    ? <span className="inline-flex items-center gap-1"><BatteryCharging className="h-4 w-4" />{log.batteryPercent}% battery</span>
    : <span className="inline-flex items-center gap-1"><Fuel className="h-4 w-4" />{log.fuelPercent}% fuel</span>;

function Photo({ photo }) {
  if (!photo) return <div className="grid aspect-[4/3] place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400 dark:border-ink-600">Not captured yet</div>;
  return (
    <a href={photo.url} target="_blank" rel="noreferrer">
      <img src={photo.url} alt={photo.angle} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" />
    </a>
  );
}

function Side({ title, log }) {
  const me = useSelector((s) => s.auth.user);
  const [ack, { isLoading }] = useAcknowledgeInspectionMutation();
  if (!log) return <div className="text-sm text-slate-500">{title}: not recorded yet.</div>;
  return (
    <div className="space-y-1 text-sm">
      <div className="flex items-center justify-between">
        <div className="font-bold">{title}</div>
        {log.renterAcknowledged
          ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Renter acknowledged</Badge>
          : me?.role === 'customer' && <button className="btn-ghost !py-1 text-xs" disabled={isLoading} onClick={() => ack(log._id)}>I agree with this report</button>}
      </div>
      <div className="flex flex-wrap gap-3 text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1"><Gauge className="h-4 w-4" />{log.odometerKm.toLocaleString('en-IN')} km</span>
        <Level log={log} />
        <span className="text-xs text-slate-500">{fmtDateTime(log.createdAt)} · {log.inspector?.name}</span>
      </div>
    </div>
  );
}

/** Side-by-side pickup vs return report with computed deltas. */
export default function InspectionCompare({ bookingId }) {
  const { data, isLoading, error } = useGetInspectionsQuery(bookingId);
  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const { pickup, return: ret, angles, comparison: c } = data;
  const byAngle = (log, a) => log?.photos?.find((p) => p.angle === a);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Side title="Pickup" log={pickup} />
        <Side title="Return" log={ret} />
      </div>

      {c && (
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-100 p-4 text-sm dark:bg-ink-900 sm:grid-cols-4">
          <div><div className="label">Distance driven</div><div className="text-lg font-bold">{c.tripKm} km</div><div className="text-xs text-slate-500">{c.includedKm} km included</div></div>
          <div><div className="label">Extra km charge</div><div className="text-lg font-bold">{fmtINR(c.extraKmCharge)}</div><div className="text-xs text-slate-500">{c.extraKm} km over</div></div>
          <div><div className="label">Late fee</div><div className="text-lg font-bold">{fmtINR(c.lateFee)}</div><div className="text-xs text-slate-500">{c.lateMinutes} min late</div></div>
          <div><div className="label">New damage est.</div><div className="text-lg font-bold">{fmtINR(c.damageCost)}</div><div className="text-xs text-slate-500">{c.newDamages.length} item(s)</div></div>
          {(c.fuelDelta != null || c.batteryDelta != null) && (
            <div className="col-span-2 sm:col-span-4 text-xs text-slate-600 dark:text-slate-300">
              {c.batteryDelta != null ? `Battery change: ${c.batteryDelta > 0 ? '+' : ''}${c.batteryDelta}%` : `Fuel change: ${c.fuelDelta > 0 ? '+' : ''}${c.fuelDelta}%`}
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        {angles.map((a) => (
          <div key={a}>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{titleCase(a)}</div>
            <div className="grid grid-cols-2 gap-3">
              <Photo photo={byAngle(pickup, a)} />
              <Photo photo={byAngle(ret, a)} />
            </div>
          </div>
        ))}
      </div>

      {[['Damages at pickup', pickup], ['Damages at return', ret]].map(([title, log]) =>
        log?.damages?.length ? (
          <div key={title}>
            <div className="mb-1 flex items-center gap-1 text-sm font-bold"><AlertOctagon className="h-4 w-4 text-amber-600" />{title}</div>
            <ul className="space-y-1 text-sm">
              {log.damages.map((d) => (
                <li key={d._id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-ink-600">
                  <Badge tone={d.severity === 'major' ? 'red' : d.severity === 'moderate' ? 'amber' : 'slate'}>{d.severity}</Badge>
                  <span>{d.angle ? `${titleCase(d.angle)}: ` : ''}{d.description}</span>
                  {d.estimatedCost > 0 && <span className="ml-auto text-slate-500">{fmtINR(d.estimatedCost)}</span>}
                </li>
              ))}
            </ul>
          </div>
        ) : null
      )}
    </div>
  );
}
