import { useDispatch, useSelector } from 'react-redux';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useGetVehiclesQuery, useGetBranchesQuery } from '../app/apiSlice.js';
import { setFilter, clearFilters } from '../features/fleet/fleetFilterSlice.js';
import { setDraft } from '../features/booking/bookingDraftSlice.js';
import VehicleCard from '../components/VehicleCard.jsx';
import { Spinner, ErrorBox, Field } from '../components/ui.jsx';
import { toIso } from '../utils/format.js';

export default function Vehicles() {
  const f = useSelector((s) => s.fleetFilter);
  const dispatch = useDispatch();
  const { data: bd } = useGetBranchesQuery();

  const windowSet = f.startAt && f.endAt && new Date(f.endAt) > new Date(f.startAt);
  const params = {
    ...(f.branch && { branch: f.branch }),
    ...(f.fuelType && { fuelType: f.fuelType }),
    ...(f.category && { category: f.category }),
    ...(f.q && { q: f.q }),
    ...(windowSet && { startAt: toIso(f.startAt), endAt: toIso(f.endAt) }),
  };
  const { data, isFetching, error } = useGetVehiclesQuery(params);
  const set = (k) => (e) => {
    dispatch(setFilter({ [k]: e.target.value }));
    if (k === 'startAt' || k === 'endAt') dispatch(setDraft({ [k]: e.target.value })); // carry the window into the booking draft
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Find your ride</h1>
        <p className="text-sm text-slate-500">Set your dates to see only vehicles that are truly free, including turnaround time between trips.</p>
      </div>

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Pickup"><input type="datetime-local" className="input" value={f.startAt} onChange={set('startAt')} /></Field>
        <Field label="Return"><input type="datetime-local" className="input" value={f.endAt} onChange={set('endAt')} min={f.startAt} /></Field>
        <Field label="Branch">
          <select className="input" value={f.branch} onChange={set('branch')}>
            <option value="">All branches</option>
            {bd?.branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Fuel / EV">
          <select className="input" value={f.fuelType} onChange={set('fuelType')}>
            <option value="">Any</option>
            {['EV', 'Petrol', 'Diesel', 'Hybrid'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label="Category">
          <select className="input" value={f.category} onChange={set('category')}>
            <option value="">Any</option>
            {['hatchback', 'sedan', 'suv', 'muv', 'luxury'].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input className="input pl-9" placeholder="Make, model or plate" value={f.q} onChange={set('q')} />
            </div>
          </Field>
        </div>
        <div className="flex items-end">
          <button className="btn-ghost w-full" onClick={() => dispatch(clearFilters())}><SlidersHorizontal className="h-4 w-4" /> Reset</button>
        </div>
      </div>

      <ErrorBox error={error} />
      {isFetching && !data ? <Spinner label="Finding vehicles" /> : (
        <>
          <div className="text-sm text-slate-500">
            {data?.vehicles.length ?? 0} vehicle(s) {windowSet ? 'available for your dates' : 'in the fleet'}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data?.vehicles.map((v) => <VehicleCard key={v._id} v={v} windowChecked={!!data.windowChecked} />)}
          </div>
          {data && !data.vehicles.length && <div className="card text-center text-slate-500">No vehicles match. Try different dates or filters.</div>}
        </>
      )}
    </div>
  );
}
