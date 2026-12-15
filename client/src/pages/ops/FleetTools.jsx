import { useState } from 'react';
import { Search, Wrench, CheckCircle2 } from 'lucide-react';
import {
  useLazyChallanLookupQuery, useGetMaintenanceQuery, useCreateMaintenanceMutation, useCompleteMaintenanceMutation, useGetVehiclesQuery,
} from '../../app/apiSlice.js';
import { Spinner, ErrorBox, Field, StatusBadge, Badge } from '../../components/ui.jsx';
import { fmtDate, fmtDateTime, errMsg, titleCase, toIso, toLocalInput } from '../../utils/format.js';

function ChallanLookup() {
  const [plate, setPlate] = useState('');
  const [ts, setTs] = useState(toLocalInput(new Date()));
  const [run, { data, error, isFetching }] = useLazyChallanLookupQuery();
  return (
    <div className="card space-y-3">
      <h2 className="flex items-center gap-2 font-bold"><Search className="h-4 w-4" /> Challan / toll matcher</h2>
      <p className="text-sm text-slate-500">Enter the plate and the violation timestamp to find who had the vehicle.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Plate"><input className="input" placeholder="GJ06AB1001" value={plate} onChange={(e) => setPlate(e.target.value)} /></Field>
        <Field label="Violation time"><input type="datetime-local" className="input" value={ts} onChange={(e) => setTs(e.target.value)} /></Field>
        <div className="flex items-end"><button className="btn-primary w-full" disabled={!plate || isFetching} onClick={() => run({ plate, timestamp: toIso(ts) })}>{isFetching ? 'Searching...' : 'Find renter'}</button></div>
      </div>
      <ErrorBox error={error} />
      {data && (
        <div className="space-y-2 text-sm">
          <div className="text-slate-500">{data.vehicle.name} ({data.vehicle.plateNumber})</div>
          {data.result === 'no_active_booking' && <div className="rounded-xl bg-slate-100 p-3 dark:bg-ink-900">No booking covered that moment. The vehicle was not on rent.</div>}
          {data.matches.map((m) => (
            <div key={m.bookingId} className="space-y-1 rounded-xl border border-emerald-400 p-3">
              <div className="flex items-center justify-between"><b>{m.renter.name}</b><Badge tone={m.confidence === 'exact' ? 'green' : 'amber'}>{titleCase(m.confidence)}</Badge></div>
              <div className="text-slate-500">{m.renter.email} {m.renter.phone && `· ${m.renter.phone}`}</div>
              <div>Booking {m.reference}: {fmtDateTime(m.window.from)} → {fmtDateTime(m.window.to)}</div>
              {m.renter.licenseNumber && <div>Licence: {m.renter.licenseNumber}</div>}
              {m.note && <div className="text-amber-700 dark:text-amber-400">{m.note}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Maintenance() {
  const { data: veh } = useGetVehiclesQuery({});
  const { data, isLoading, error } = useGetMaintenanceQuery({});
  const [create, { isLoading: creating }] = useCreateMaintenanceMutation();
  const [complete] = useCompleteMaintenanceMutation();
  const [f, setF] = useState({ vehicle: '', type: 'routine_service', critical: false, scheduledFor: toLocalInput(new Date(Date.now() + 86400000)), notes: '' });
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try { await create({ ...f, scheduledFor: toIso(f.scheduledFor), notes: f.notes || undefined }).unwrap(); setF({ ...f, notes: '' }); } catch (x) { setErr(errMsg(x)); }
  };
  const done = async (id) => {
    const km = window.prompt('Next service due at odometer km (optional):');
    setErr('');
    try { await complete({ id, ...(km ? { nextServiceKm: Number(km) } : {}) }).unwrap(); } catch (x) { setErr(errMsg(x)); }
  };

  return (
    <div className="card space-y-4">
      <h2 className="flex items-center gap-2 font-bold"><Wrench className="h-4 w-4" /> Maintenance</h2>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2"><Field label="Vehicle"><select required className="input" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}><option value="">Select...</option>{veh?.vehicles.map((v) => <option key={v._id} value={v._id}>{v.plateNumber} · {v.make} {v.model}</option>)}</select></Field></div>
        <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{['routine_service', 'tyre', 'brake', 'battery', 'repair', 'document_renewal', 'cleaning'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="Scheduled for"><input type="datetime-local" className="input" value={f.scheduledFor} onChange={(e) => setF({ ...f, scheduledFor: e.target.value })} /></Field></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={f.critical} onChange={(e) => setF({ ...f, critical: e.target.checked })} /> Critical</label>
        <div className="sm:col-span-5"><input className="input" placeholder="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <button className="btn-primary" disabled={creating}>Schedule</button>
      </form>
      <p className="text-xs text-slate-500">A critical task whose date has passed blocks the vehicle from new bookings until it is completed.</p>
      <ErrorBox error={error} />
      <ErrorBox>{err}</ErrorBox>
      {isLoading ? <Spinner /> : (
        <ul className="space-y-2 text-sm">
          {data?.records.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 dark:border-ink-600">
              <div><b>{r.vehicle?.plateNumber}</b> · {titleCase(r.type)} {r.critical && <Badge tone="red">critical</Badge>}<div className="text-xs text-slate-500">{fmtDate(r.scheduledFor)} {r.notes && `· ${r.notes}`}</div></div>
              <div className="flex items-center gap-2"><StatusBadge value={r.status} />{r.status !== 'completed' && <button className="btn-ghost !py-1" onClick={() => done(r._id)}><CheckCircle2 className="h-4 w-4" /> Done</button>}</div>
            </li>
          ))}
          {!data?.records.length && <li className="text-slate-500">No maintenance records.</li>}
        </ul>
      )}
    </div>
  );
}

export default function FleetTools() {
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Fleet tools</h1>
      <ChallanLookup />
      <Maintenance />
    </div>
  );
}
