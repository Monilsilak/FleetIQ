import { useState } from 'react';
import { Building2, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import {
  useGetAdminBranchesQuery, useCreateBranchMutation, useUpdateBranchMutation, useDeleteBranchMutation,
} from '../../app/apiSlice.js';
import { Spinner, ErrorBox, Field, Modal, Badge } from '../../components/ui.jsx';
import { errMsg } from '../../utils/format.js';

const EMPTY = { name: '', code: '', city: '', address: '', lat: '', lng: '', openHour: 6, closeHour: 22, defaultBufferMinutes: 60, isActive: true };
const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

function BranchForm({ branch, onDone }) {
  const editing = !!branch;
  const [f, setF] = useState(() => (branch ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, branch[k] ?? EMPTY[k]])) } : EMPTY));
  const [error, setError] = useState('');
  const [details, setDetails] = useState([]);
  const [create, { isLoading: creating }] = useCreateBranchMutation();
  const [update, { isLoading: updating }] = useUpdateBranchMutation();
  const busy = creating || updating;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setDetails([]);
    // Send only filled-in values; numbers as numbers.
    const body = {};
    ['name', 'code', 'city', 'address'].forEach((k) => { if (String(f[k]).trim()) body[k] = String(f[k]).trim(); });
    ['lat', 'lng', 'openHour', 'closeHour', 'defaultBufferMinutes'].forEach((k) => { if (f[k] !== '' && f[k] != null) body[k] = Number(f[k]); });
    body.isActive = !!f.isActive;
    try {
      if (editing) await update({ id: branch._id, ...body }).unwrap();
      else await create(body).unwrap();
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setDetails(err?.data?.error?.details || []);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><Field label="Branch name"><input className="input" required minLength={2} value={f.name} onChange={set('name')} placeholder="Vadodara Central" /></Field></div>
        <Field label="Code" hint="Short unique code, e.g. VAD"><input className="input uppercase" required minLength={2} maxLength={10} value={f.code} onChange={set('code')} /></Field>
        <Field label="City"><input className="input" value={f.city} onChange={set('city')} /></Field>
        <div className="sm:col-span-2"><Field label="Address"><input className="input" value={f.address} onChange={set('address')} /></Field></div>
      </div>

      <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-ink-600 sm:grid-cols-2">
        <legend className="px-1 text-xs font-bold uppercase text-slate-500">Location (used to find nearby EV chargers)</legend>
        <Field label="Latitude"><input type="number" step="any" min="-90" max="90" required={!editing} className="input" value={f.lat} onChange={set('lat')} placeholder="22.3072" /></Field>
        <Field label="Longitude"><input type="number" step="any" min="-180" max="180" required={!editing} className="input" value={f.lng} onChange={set('lng')} placeholder="73.1812" /></Field>
        <p className="text-xs text-slate-500 sm:col-span-2">Tip: in Google Maps, right-click the branch location and click the coordinates to copy them.</p>
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-ink-600 sm:grid-cols-3">
        <legend className="px-1 text-xs font-bold uppercase text-slate-500">Operations</legend>
        <Field label="Opens (hour, 0-23)"><input type="number" min="0" max="23" className="input" value={f.openHour} onChange={set('openHour')} /></Field>
        <Field label="Closes (hour, 0-23)"><input type="number" min="0" max="23" className="input" value={f.closeHour} onChange={set('closeHour')} /></Field>
        <Field label="Turnaround buffer (min)" hint="Cleaning and inspection time between trips"><input type="number" min="0" max="1440" className="input" value={f.defaultBufferMinutes} onChange={set('defaultBufferMinutes')} /></Field>
      </fieldset>

      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Active (customers can pick vehicles from this branch)</label>

      <ErrorBox>{error}</ErrorBox>
      {details.map((d) => <div key={`${d.path}${d.message}`} className="text-xs text-red-600">{d.path}: {d.message}</div>)}
      <button className="btn-primary w-full !py-3" disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add branch'}</button>
    </form>
  );
}

export default function BranchManager() {
  const { data, isLoading, error } = useGetAdminBranchesQuery();
  const [update] = useUpdateBranchMutation();
  const [remove] = useDeleteBranchMutation();
  const [modal, setModal] = useState(null);
  const [actionError, setActionError] = useState('');

  const toggle = async (b) => {
    setActionError('');
    try { await update({ id: b._id, isActive: !b.isActive }).unwrap(); } catch (e) { setActionError(errMsg(e)); }
  };
  const del = async (b) => {
    if (!window.confirm(`Delete branch "${b.name}"? This cannot be undone.`)) return;
    setActionError('');
    try { await remove(b._id).unwrap(); } catch (e) { setActionError(errMsg(e)); }
  };

  if (isLoading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Branches</h1>
          <p className="text-sm text-slate-500">Pickup and return locations, opening hours and turnaround buffer.</p>
        </div>
        <button className="btn-primary" onClick={() => setModal({})}><Plus className="h-4 w-4" /> Add branch</button>
      </div>
      <ErrorBox error={error} />
      <ErrorBox>{actionError}</ErrorBox>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.branches.map((b) => (
          <div key={b._id} className={`card space-y-3 ${b.isActive ? '' : 'opacity-60'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 dark:bg-ink-700"><Building2 className="h-4 w-4" /></span>
                <div><div className="font-bold">{b.name}</div><div className="text-xs text-slate-500">{b.code}{b.city ? ` · ${b.city}` : ''}</div></div>
              </div>
              <Badge tone={b.isActive ? 'green' : 'slate'}>{b.isActive ? 'Active' : 'Inactive'}</Badge>
            </div>
            {b.address && <div className="text-sm text-slate-600 dark:text-slate-300">{b.address}</div>}
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div><dt className="label">Hours</dt><dd>{hourLabel(b.openHour)}-{hourLabel(b.closeHour)}</dd></div>
              <div><dt className="label">Buffer</dt><dd>{b.defaultBufferMinutes} min</dd></div>
              <div><dt className="label">Vehicles</dt><dd>{b.vehicleCount}</dd></div>
              <div><dt className="label">Staff</dt><dd>{b.staffCount}</dd></div>
              <div className="col-span-2"><dt className="label">Coordinates</dt><dd className="text-xs">{b.lat?.toFixed?.(4)}, {b.lng?.toFixed?.(4)}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost !py-1" onClick={() => setModal({ branch: b })}><Pencil className="h-4 w-4" /> Edit</button>
              <button className="btn-ghost !py-1" onClick={() => toggle(b)}><Power className="h-4 w-4" /> {b.isActive ? 'Deactivate' : 'Activate'}</button>
              <button className="btn-ghost !py-1 text-red-600" onClick={() => del(b)}><Trash2 className="h-4 w-4" /> Delete</button>
            </div>
          </div>
        ))}
      </div>
      {data && !data.branches.length && <div className="card text-center text-slate-500">No branches yet.</div>}

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.branch ? `Edit ${modal.branch.name}` : 'Add branch'}>
        {modal && <BranchForm key={modal.branch?._id || 'new'} branch={modal.branch} onDone={() => setModal(null)} />}
      </Modal>
    </div>
  );
}
