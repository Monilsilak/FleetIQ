import { useState } from 'react';
import { Camera, PlayCircle, CheckCircle2, Columns2, Wallet } from 'lucide-react';
import {
  useGetBookingsQuery, useStartBookingMutation, useCompleteBookingMutation, useCreateInspectionMutation, useSettleDepositMutation,
} from '../../app/apiSlice.js';
import { Spinner, ErrorBox, StatusBadge, Modal, Field } from '../../components/ui.jsx';
import InspectionCompare from '../../components/InspectionCompare.jsx';
import ImagePicker from '../../components/ImagePicker.jsx';
import { fmtDateTime, fmtINR, errMsg, titleCase } from '../../utils/format.js';

const ANGLES = ['front', 'rear', 'left', 'right', 'interior', 'odometer'];

function InspectionForm({ booking, type, onDone }) {
  const [create, { isLoading }] = useCreateInspectionMutation();
  const ev = booking.vehicle?.fuelType === 'EV';
  const [v, setV] = useState({ odometerKm: '', level: '', notes: '' });
  const [photos, setPhotos] = useState({});
  const [damages, setDamages] = useState([]);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const missing = ANGLES.filter((a) => !photos[a]);
    if (missing.length) return setError(`Add a photo for: ${missing.join(', ')}`);
    const fd = new FormData();
    fd.append('bookingId', booking._id);
    fd.append('type', type);
    fd.append('odometerKm', v.odometerKm);
    fd.append(ev ? 'batteryPercent' : 'fuelPercent', v.level);
    if (v.notes) fd.append('notes', v.notes);
    const clean = damages.filter((d) => d.description?.trim()).map((d) => ({ ...d, estimatedCost: Number(d.estimatedCost) || 0 }));
    if (clean.length) fd.append('damages', JSON.stringify(clean));
    ANGLES.forEach((a) => fd.append(a, photos[a]));
    try { await create(fd).unwrap(); onDone(); } catch (err) { setError(errMsg(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Odometer (km)"><input type="number" min="0" required className="input" value={v.odometerKm} onChange={(e) => setV({ ...v, odometerKm: e.target.value })} /></Field>
        <Field label={ev ? 'Battery %' : 'Fuel %'}><input type="number" min="0" max="100" required className="input" value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })} /></Field>
      </div>
      <div>
        <div className="label">Photos · {ANGLES.filter((a) => photos[a]).length}/{ANGLES.length} added (all 6 angles required)</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {ANGLES.map((a) => (
            <ImagePicker
              key={a}
              label={titleCase(a)}
              file={photos[a]}
              capture="environment"
              disabled={isLoading}
              onChange={(f) => setPhotos((p) => ({ ...p, [a]: f }))}
            />
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">Photos are resized automatically before upload, so large phone pictures are fine.</p>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><div className="label !mb-0">Damages</div>
          <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => setDamages([...damages, { angle: 'front', description: '', severity: 'minor', estimatedCost: 0 }])}>+ Add damage</button>
        </div>
        {damages.map((d, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-6">
            <select className="input sm:col-span-1" value={d.angle} onChange={(e) => setDamages(damages.map((x, j) => (j === i ? { ...x, angle: e.target.value } : x)))}>{ANGLES.map((a) => <option key={a}>{a}</option>)}</select>
            <input className="input sm:col-span-2" placeholder="Description" value={d.description} onChange={(e) => setDamages(damages.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <select className="input" value={d.severity} onChange={(e) => setDamages(damages.map((x, j) => (j === i ? { ...x, severity: e.target.value } : x)))}>{['minor', 'moderate', 'major'].map((s) => <option key={s}>{s}</option>)}</select>
            <input type="number" min="0" className="input" placeholder="Est. cost" value={d.estimatedCost} onChange={(e) => setDamages(damages.map((x, j) => (j === i ? { ...x, estimatedCost: e.target.value } : x)))} />
            <button type="button" className="btn-ghost !px-2" onClick={() => setDamages(damages.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
      </div>
      <Field label="Notes"><textarea className="input" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      <ErrorBox>{error}</ErrorBox>
      <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Uploading photos...' : `Save ${type} inspection`}</button>
    </form>
  );
}

function SettleForm({ booking, suggestion, onDone }) {
  const [settle, { isLoading }] = useSettleDepositMutation();
  const deposit = booking.pricing?.securityDeposit ?? 0;
  const [amount, setAmount] = useState(suggestion?.suggestedDeduction ?? 0);
  const [reason, setReason] = useState(suggestion?.suggestedDeduction ? `Extra km ${fmtINR(suggestion.extraKmCharge)}, late fee ${fmtINR(suggestion.lateFee)}, damage ${fmtINR(suggestion.damageCost)}` : '');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try { await settle({ bookingId: booking._id, deductionAmount: Number(amount), reason: reason || undefined }).unwrap(); onDone(); } catch (err) { setError(errMsg(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-ink-900">
        Deposit held: <b>{fmtINR(deposit)}</b>.{suggestion && <> Suggested deduction: <b>{fmtINR(suggestion.suggestedDeduction)}</b>.</>} The remainder is refunded to the renter's original payment method.
      </div>
      <Field label="Deduction (INR)" hint={`Refund to renter: ${fmtINR(Math.max(0, deposit - Number(amount || 0)))}`}>
        <input type="number" min="0" max={deposit} className="input" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Reason (required if deducting)"><textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <ErrorBox>{error}</ErrorBox>
      <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Processing...' : Number(amount) > 0 ? 'Deduct & refund remainder' : 'Release full deposit'}</button>
    </form>
  );
}

export default function OpsBookings() {
  const [status, setStatus] = useState('');
  const { data, isLoading, error } = useGetBookingsQuery({ ...(status && { status }), limit: 100 });
  const [start] = useStartBookingMutation();
  const [complete] = useCompleteBookingMutation();
  const [modal, setModal] = useState(null); // { kind, booking, suggestion }
  const [actionError, setActionError] = useState('');

  const run = async (fn, arg, after) => {
    setActionError('');
    try { const res = await fn(arg).unwrap(); after?.(res); } catch (e) { setActionError(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold tracking-tight">Bookings</h1>
        <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['pending', 'confirmed', 'active', 'completed', 'cancelled', 'expired'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <ErrorBox error={error} />
      <ErrorBox>{actionError}</ErrorBox>
      {isLoading ? <Spinner /> : (
        <div className="card overflow-x-auto !p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-ink-600">
              <tr><th className="p-3">Ref</th><th className="p-3">Vehicle</th><th className="p-3">Renter</th><th className="p-3">Window</th><th className="p-3">Status</th><th className="p-3">Deposit</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {data?.bookings.map((b) => (
                <tr key={b._id} className="border-b border-slate-100 align-top dark:border-ink-700">
                  <td className="p-3 font-mono text-xs">{b.reference}</td>
                  <td className="p-3">{b.vehicle?.make} {b.vehicle?.model}<div className="text-xs text-slate-500">{b.vehicle?.plateNumber}</div></td>
                  <td className="p-3">{b.customer?.name}<div className="text-xs text-slate-500">{b.customer?.email}</div></td>
                  <td className="p-3 whitespace-nowrap">{fmtDateTime(b.startAt)}<br />{fmtDateTime(b.endAt)}</td>
                  <td className="p-3"><div className="flex flex-col items-start gap-1"><StatusBadge value={b.status} /><StatusBadge value={b.paymentStatus} /></div></td>
                  <td className="p-3"><StatusBadge value={b.depositStatus} /></td>
                  <td className="p-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {b.status === 'confirmed' && <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'pickup', booking: b })}><Camera className="h-4 w-4" />Pickup check</button>}
                      {b.status === 'confirmed' && <button className="btn-primary !py-1" onClick={() => run(start, b._id)}><PlayCircle className="h-4 w-4" />Hand over</button>}
                      {b.status === 'active' && <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'return', booking: b })}><Camera className="h-4 w-4" />Return check</button>}
                      {b.status === 'active' && <button className="btn-primary !py-1" onClick={() => run(complete, b._id, (res) => setModal({ kind: 'settle', booking: b, suggestion: res.settlementSuggestion }))}><CheckCircle2 className="h-4 w-4" />Complete</button>}
                      {['active', 'completed'].includes(b.status) && <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'compare', booking: b })}><Columns2 className="h-4 w-4" />Compare</button>}
                      {b.status === 'completed' && b.depositStatus === 'held' && b.paymentStatus === 'paid' && <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'settle', booking: b })}><Wallet className="h-4 w-4" />Settle deposit</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.bookings.length && <div className="p-6 text-center text-slate-500">No bookings.</div>}
        </div>
      )}

      <Modal open={modal?.kind === 'pickup' || modal?.kind === 'return'} onClose={() => setModal(null)} title={`${titleCase(modal?.kind || '')} inspection · ${modal?.booking?.reference}`} wide>
        {modal && (modal.kind === 'pickup' || modal.kind === 'return') && <InspectionForm booking={modal.booking} type={modal.kind} onDone={() => setModal(null)} />}
      </Modal>
      <Modal open={modal?.kind === 'compare'} onClose={() => setModal(null)} title={`Before / after · ${modal?.booking?.reference}`} wide>
        {modal?.kind === 'compare' && <InspectionCompare bookingId={modal.booking._id} />}
      </Modal>
      <Modal open={modal?.kind === 'settle'} onClose={() => setModal(null)} title={`Settle deposit · ${modal?.booking?.reference}`}>
        {modal?.kind === 'settle' && <SettleForm booking={modal.booking} suggestion={modal.suggestion} onDone={() => setModal(null)} />}
      </Modal>
    </div>
  );
}
