import { useMemo, useState } from 'react';
import { Car, Pencil, Plus, Power, Zap } from 'lucide-react';
import { useGetAdminVehiclesQuery, useGetBranchesQuery, useCreateVehicleMutation, useUpdateVehicleMutation } from '../../app/apiSlice.js';
import { Spinner, ErrorBox, Field, Modal, StatusBadge, Badge } from '../../components/ui.jsx';
import ImagePicker from '../../components/ImagePicker.jsx';
import { errMsg, fmtINR, titleCase } from '../../utils/format.js';

const CATEGORIES = ['hatchback', 'sedan', 'suv', 'muv', 'luxury', 'bike', 'scooter'];
const FUELS = ['Petrol', 'Diesel', 'Hybrid', 'EV'];
const CONNECTORS = ['CCS2', 'CHAdeMO', 'Type2', 'GB/T', 'Bharat AC-001'];
const EV_KEYS = ['batteryCapacityKwh', 'currentChargePercent', 'estimatedRangeKm', 'connectorType'];

const inYears = (y) => { const d = new Date(); d.setFullYear(d.getFullYear() + y); return d.toISOString().slice(0, 10); };
const dateOnly = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

const EMPTY = {
  plateNumber: '', make: '', model: '', year: new Date().getFullYear(), category: 'sedan', seats: 5, branch: '', fuelType: 'Petrol',
  batteryCapacityKwh: '', currentChargePercent: 100, estimatedRangeKm: '', connectorType: 'CCS2',
  hourlyRate: '', dailyRate: '', includedKmPerDay: 200, extraKmRate: 10, securityDeposit: 5000, odometerKm: 0,
  insuranceExpiry: inYears(1), pucExpiry: inYears(0.5), permitExpiry: inYears(1),
  nextServiceKm: '', nextServiceDate: '', status: 'available',
};

const fromVehicle = (v) => ({
  ...EMPTY,
  ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, v[k] ?? EMPTY[k]])),
  branch: v.branch?._id || v.branch || '',
  insuranceExpiry: dateOnly(v.insuranceExpiry),
  pucExpiry: dateOnly(v.pucExpiry),
  permitExpiry: dateOnly(v.permitExpiry),
  nextServiceDate: dateOnly(v.nextServiceDate),
  nextServiceKm: v.nextServiceKm ?? '',
});

function VehicleForm({ vehicle, branches, onDone }) {
  const editing = !!vehicle;
  const [f, setF] = useState(() => (vehicle ? fromVehicle(vehicle) : { ...EMPTY, branch: branches?.[0]?._id || '' }));
  const [image, setImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState([]);
  const [create, { isLoading: creating }] = useCreateVehicleMutation();
  const [update, { isLoading: updating }] = useUpdateVehicleMutation();
  const busy = creating || updating;
  const ev = f.fuelType === 'EV';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setDetails([]);
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => {
      if (v === '' || v == null) return;
      if (!ev && EV_KEYS.includes(k)) return;
      fd.append(k, v);
    });
    if (image) fd.append('image', image);
    if (editing && removeImage && !image) fd.append('removeImage', 'true');
    try {
      if (editing) await update({ id: vehicle._id, body: fd }).unwrap();
      else await create(fd).unwrap();
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setDetails(err?.data?.error?.details || []);
    }
  };

  const existing = editing && !removeImage ? vehicle.imageUrl : null;

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-5 md:grid-cols-3">
        <div className="space-y-2">
          <ImagePicker label="Vehicle photo" file={image} existingUrl={existing} onChange={setImage} maxDim={1400} aspect="aspect-[4/3]" disabled={busy} hint="JPG, PNG or WEBP. Large photos are resized automatically." />
          {editing && vehicle.imageUrl && !image && (
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} /> Remove current photo</label>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:col-span-2">
          <Field label="Plate number"><input className="input uppercase" required minLength={4} value={f.plateNumber} onChange={set('plateNumber')} placeholder="GJ06AB1234" /></Field>
          <Field label="Branch">
            <select className="input" required value={f.branch} onChange={set('branch')}>
              <option value="">Select branch...</option>
              {branches?.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Make"><input className="input" required value={f.make} onChange={set('make')} placeholder="Tata" /></Field>
          <Field label="Model"><input className="input" required value={f.model} onChange={set('model')} placeholder="Nexon EV" /></Field>
          <Field label="Year"><input type="number" className="input" min="1990" max="2100" value={f.year} onChange={set('year')} /></Field>
          <Field label="Seats"><input type="number" className="input" min="1" max="20" value={f.seats} onChange={set('seats')} /></Field>
          <Field label="Category"><select className="input" value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select></Field>
          <Field label="Fuel type"><select className="input" value={f.fuelType} onChange={set('fuelType')}>{FUELS.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
      </div>

      {ev && (
        <fieldset className="grid gap-3 rounded-xl border border-volt-500/40 p-3 sm:grid-cols-4">
          <legend className="flex items-center gap-1 px-1 text-xs font-bold uppercase text-volt-700 dark:text-volt-400"><Zap className="h-3.5 w-3.5" /> EV details</legend>
          <Field label="Battery (kWh)"><input type="number" step="0.1" min="1" required className="input" value={f.batteryCapacityKwh} onChange={set('batteryCapacityKwh')} /></Field>
          <Field label="Range (km)"><input type="number" min="1" required className="input" value={f.estimatedRangeKm} onChange={set('estimatedRangeKm')} /></Field>
          <Field label="Current charge %"><input type="number" min="0" max="100" className="input" value={f.currentChargePercent} onChange={set('currentChargePercent')} /></Field>
          <Field label="Connector"><select className="input" value={f.connectorType} onChange={set('connectorType')}>{CONNECTORS.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </fieldset>
      )}

      <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-ink-600 sm:grid-cols-3 lg:grid-cols-6">
        <legend className="px-1 text-xs font-bold uppercase text-slate-500">Pricing (INR)</legend>
        <Field label="Per hour"><input type="number" min="0" required className="input" value={f.hourlyRate} onChange={set('hourlyRate')} /></Field>
        <Field label="Per day"><input type="number" min="0" required className="input" value={f.dailyRate} onChange={set('dailyRate')} /></Field>
        <Field label="Km / day included"><input type="number" min="0" className="input" value={f.includedKmPerDay} onChange={set('includedKmPerDay')} /></Field>
        <Field label="Extra km rate"><input type="number" min="0" className="input" value={f.extraKmRate} onChange={set('extraKmRate')} /></Field>
        <Field label="Security deposit"><input type="number" min="0" className="input" value={f.securityDeposit} onChange={set('securityDeposit')} /></Field>
        <Field label="Odometer (km)"><input type="number" min="0" className="input" value={f.odometerKm} onChange={set('odometerKm')} /></Field>
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-ink-600 sm:grid-cols-3 lg:grid-cols-5">
        <legend className="px-1 text-xs font-bold uppercase text-slate-500">Compliance & service (expired documents block bookings)</legend>
        <Field label="Insurance expiry"><input type="date" required className="input" value={f.insuranceExpiry} onChange={set('insuranceExpiry')} /></Field>
        <Field label="PUC expiry"><input type="date" required className="input" value={f.pucExpiry} onChange={set('pucExpiry')} /></Field>
        <Field label="Permit expiry"><input type="date" required className="input" value={f.permitExpiry} onChange={set('permitExpiry')} /></Field>
        <Field label="Next service at (km)"><input type="number" min="0" className="input" value={f.nextServiceKm} onChange={set('nextServiceKm')} /></Field>
        <Field label="Next service date"><input type="date" className="input" value={f.nextServiceDate} onChange={set('nextServiceDate')} /></Field>
      </fieldset>

      <Field label="Status">
        <select className="input !w-auto" value={f.status} onChange={set('status')}>
          <option value="available">Available</option>
          <option value="maintenance">In maintenance (not bookable)</option>
          {editing && <option value="retired">Retired (hidden from customers)</option>}
        </select>
      </Field>

      <ErrorBox>{error}</ErrorBox>
      {details.map((d) => <div key={`${d.path}${d.message}`} className="text-xs text-red-600">{d.path}: {d.message}</div>)}
      <button className="btn-primary w-full !py-3" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add vehicle'}</button>
    </form>
  );
}

export default function VehicleManager() {
  const { data, isLoading, error } = useGetAdminVehiclesQuery();
  const { data: bd } = useGetBranchesQuery();
  const [update] = useUpdateVehicleMutation();
  const [modal, setModal] = useState(null); // { vehicle? } when open
  const [filter, setFilter] = useState('');
  const [actionError, setActionError] = useState('');

  const vehicles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data?.vehicles || []).filter((v) => !q || `${v.make} ${v.model} ${v.plateNumber}`.toLowerCase().includes(q));
  }, [data, filter]);

  const toggleRetire = async (v) => {
    const retire = v.status !== 'retired';
    if (!window.confirm(retire ? `Retire ${v.plateNumber}? It will be hidden from customers.` : `Reactivate ${v.plateNumber}?`)) return;
    setActionError('');
    try { await update({ id: v._id, body: { status: retire ? 'retired' : 'available' } }).unwrap(); } catch (e) { setActionError(errMsg(e)); }
  };

  if (isLoading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Manage fleet</h1>
          <p className="text-sm text-slate-500">Add vehicles, upload their photo, and keep documents up to date.</p>
        </div>
        <div className="flex gap-2">
          <input className="input !w-56" placeholder="Search make, model, plate" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="btn-primary" onClick={() => setModal({})}><Plus className="h-4 w-4" /> Add vehicle</button>
        </div>
      </div>
      <ErrorBox error={error} />
      <ErrorBox>{actionError}</ErrorBox>

      <div className="card overflow-x-auto !p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-ink-600">
            <tr><th className="p-3">Vehicle</th><th className="p-3">Branch</th><th className="p-3">Fuel</th><th className="p-3">Rates</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v._id} className={`border-b border-slate-100 align-middle dark:border-ink-700 ${v.status === 'retired' ? 'opacity-60' : ''}`}>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <div className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-200 dark:bg-ink-700">
                      {v.imageUrl ? <img src={v.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Car className="h-5 w-5 text-slate-400" />}
                    </div>
                    <div><div className="font-semibold">{v.make} {v.model}</div><div className="text-xs text-slate-500">{v.plateNumber}</div></div>
                  </div>
                </td>
                <td className="p-3">{v.branch?.name}</td>
                <td className="p-3">{v.fuelType === 'EV' ? <Badge tone="volt"><Zap className="h-3 w-3" /> EV</Badge> : v.fuelType}</td>
                <td className="p-3 whitespace-nowrap">{fmtINR(v.dailyRate)}/day<div className="text-xs text-slate-500">{fmtINR(v.hourlyRate)}/hr</div></td>
                <td className="p-3">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge value={v.status} />
                    {v.status === 'available' && v.blockers.length > 0 && <span className="text-xs text-red-600">{v.blockers.map(titleCase).join(', ')}</span>}
                  </div>
                </td>
                <td className="p-3">
                  <div className="flex justify-end gap-1.5">
                    <button className="btn-ghost !py-1" onClick={() => setModal({ vehicle: v })}><Pencil className="h-4 w-4" /> Edit</button>
                    <button className="btn-ghost !py-1" onClick={() => toggleRetire(v)}><Power className="h-4 w-4" /> {v.status === 'retired' ? 'Reactivate' : 'Retire'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!vehicles.length && <div className="p-6 text-center text-slate-500">No vehicles found.</div>}
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.vehicle ? `Edit ${modal.vehicle.plateNumber}` : 'Add vehicle'} wide>
        {modal && <VehicleForm key={modal.vehicle?._id || 'new'} vehicle={modal.vehicle} branches={bd?.branches} onDone={() => setModal(null)} />}
      </Modal>
    </div>
  );
}
