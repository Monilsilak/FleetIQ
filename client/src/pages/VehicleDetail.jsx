import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { BatteryCharging, MapPin, Zap, ShieldCheck, AlertTriangle, Route } from 'lucide-react';
import {
  useGetVehicleQuery, useSimulatePriceMutation, useCreateBookingMutation, useLazyGetDistanceQuery,
  useGetRangeCheckQuery, useGetChargersQuery, useGetAvailabilityQuery,
} from '../app/apiSlice.js';
import { setDraft, resetDraft } from '../features/booking/bookingDraftSlice.js';
import PriceBreakdown from '../components/PriceBreakdown.jsx';
import PayButton from '../components/PayButton.jsx';
import { Spinner, ErrorBox, Field, Badge } from '../components/ui.jsx';
import { fmtDateTime, fmtINR, titleCase, toIso, errMsg } from '../utils/format.js';

const TIERS = [['Basic', 'Basic cover'], ['Standard', 'Standard cover'], ['Zero-Deductible', 'Zero deductible']];

export default function VehicleDetail() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const user = useSelector((s) => s.auth.user);
  const draft = useSelector((s) => s.bookingDraft);
  const { data, isLoading, error } = useGetVehicleQuery(id);
  const [simulate, { data: sim, error: simError }] = useSimulatePriceMutation();
  const [createBooking, { isLoading: booking, error: bookError }] = useCreateBookingMutation();
  const [getDistance, { data: dist, isFetching: distLoading }] = useLazyGetDistanceQuery();
  const [created, setCreated] = useState(null);

  const v = data?.vehicle;
  const validWindow = draft.startAt && draft.endAt && new Date(draft.endAt) > new Date(draft.startAt);
  const set = (k) => (e) => dispatch(setDraft({ [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value }));

  // Live "zero-surprise" quote, debounced.
  useEffect(() => {
    if (!v || !validWindow) return undefined;
    const t = setTimeout(() => {
      simulate({ vehicleId: id, startAt: toIso(draft.startAt), endAt: toIso(draft.endAt), estimatedKm: draft.estimatedKm || 0, insuranceTier: draft.insuranceTier, distanceKm: dist?.distanceKm }).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [v, id, validWindow, draft.startAt, draft.endAt, draft.estimatedKm, draft.insuranceTier, dist?.distanceKm, simulate]);

  const { data: avail } = useGetAvailabilityQuery({ id, from: validWindow ? toIso(draft.startAt) : undefined, to: validWindow ? toIso(draft.endAt) : undefined }, { skip: !validWindow });
  const isEv = v?.fuelType === 'EV';
  const rangeDist = dist?.distanceKm || (draft.estimatedKm > 0 ? draft.estimatedKm : null);
  const { data: range } = useGetRangeCheckQuery({ vehicleId: id, distanceKm: rangeDist }, { skip: !isEv || !rangeDist });
  const { data: chargers } = useGetChargersQuery({ branchId: v?.branch?._id }, { skip: !isEv || !v?.branch?._id });

  const estimate = async () => {
    if (!draft.origin || !draft.destination) return;
    const res = await getDistance({ origin: draft.origin, destination: draft.destination }).unwrap().catch(() => null);
    if (res) dispatch(setDraft({ estimatedKm: Math.round(res.distanceKm * 2) })); // round trip by default
  };

  const book = async () => {
    try {
      const res = await createBooking({
        vehicleId: id, startAt: toIso(draft.startAt), endAt: toIso(draft.endAt), insuranceTier: draft.insuranceTier,
        estimatedKm: draft.estimatedKm || 0, origin: draft.origin || undefined, destination: draft.destination || undefined,
      }).unwrap();
      setCreated(res);
    } catch { /* shown below */ }
  };

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const pricing = sim?.pricing;
  const blockers = [...(v.blockers || []), ...(sim?.blockers || [])];
  const kycOk = user?.kycStatus === 'verified';

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-2">
        <div className="card space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-2xl font-extrabold">{v.make} {v.model}</h1>
              <div className="text-sm text-slate-500">{v.plateNumber} · {v.branch?.name}</div>
            </div>
            {isEv ? <Badge tone="volt"><Zap className="h-3 w-3" /> EV</Badge> : <Badge>{v.fuelType}</Badge>}
          </div>
          {v.imageUrl && <img src={v.imageUrl} alt={`${v.make} ${v.model}`} className="h-48 w-full rounded-xl object-cover" />}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="label">Category</dt><dd>{titleCase(v.category)} · {v.seats} seats</dd></div>
            <div><dt className="label">Rates</dt><dd>{fmtINR(v.hourlyRate)}/hr · {fmtINR(v.dailyRate)}/day</dd></div>
            <div><dt className="label">Included</dt><dd>{v.includedKmPerDay} km/day · {fmtINR(v.extraKmRate)}/extra km</dd></div>
            <div><dt className="label">Deposit</dt><dd>{fmtINR(v.securityDeposit)} (refundable)</dd></div>
            {isEv && <div><dt className="label">Battery</dt><dd>{v.currentChargePercent}% of {v.batteryCapacityKwh} kWh · {v.estimatedRangeKm} km range</dd></div>}
            {isEv && <div><dt className="label">Connector</dt><dd>{v.connectorType}</dd></div>}
          </dl>
          {!v.rentable && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Not rentable right now: {v.blockers.map(titleCase).join(', ')}
            </div>
          )}
        </div>

        {isEv && (
          <div className="card space-y-2 text-sm">
            <div className="flex items-center gap-2 font-bold"><BatteryCharging className="h-4 w-4" /> EV range check</div>
            {!rangeDist && <p className="text-slate-500">Enter a route or estimated km to check whether the trip fits within range.</p>}
            {range && (
              <>
                <div className={`rounded-lg p-2 ${range.withinRange ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>
                  {range.advice} ({range.neededKm} km needed · {range.usableRangeKm} km usable now)
                </div>
              </>
            )}
            {chargers?.stations?.length > 0 && (
              <div>
                <div className="label">Chargers near {v.branch?.name} {chargers.source === 'mock' && <Badge tone="amber">sample data</Badge>}</div>
                <ul className="space-y-1">
                  {chargers.stations.slice(0, 4).map((s) => (
                    <li key={s.id} className="flex justify-between gap-2"><span>{s.name}</span><span className="text-slate-500">{s.powerKw ? `${s.powerKw} kW · ` : ''}{s.distanceKm} km</span></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {avail?.busy?.length > 0 && (
          <div className="card text-sm">
            <div className="label">Already booked around your dates</div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300">
              {avail.busy.map((b) => <li key={b._id}>{fmtDateTime(b.startAt)} → {fmtDateTime(b.blockedUntil)} <span className="text-xs text-slate-500">(incl. turnaround)</span></li>)}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-4 lg:col-span-3">
        <div className="card space-y-4">
          <h2 className="text-lg font-bold">Plan your trip</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pickup"><input type="datetime-local" className="input" value={draft.startAt} onChange={set('startAt')} /></Field>
            <Field label="Return"><input type="datetime-local" className="input" value={draft.endAt} min={draft.startAt} onChange={set('endAt')} /></Field>
            <Field label="From"><input className="input" placeholder="e.g. Vadodara" value={draft.origin} onChange={set('origin')} /></Field>
            <Field label="To"><input className="input" placeholder="e.g. Udaipur" value={draft.destination} onChange={set('destination')} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Estimated distance (km)" hint={dist ? `${dist.distanceKm} km one way · ~${dist.durationMin} min${dist.source === 'mock' ? ' (sample estimate)' : ''}` : undefined}>
              <div className="flex gap-2">
                <input type="number" min="0" className="input" value={draft.estimatedKm} onChange={set('estimatedKm')} />
                <button type="button" className="btn-ghost shrink-0" onClick={estimate} disabled={distLoading || !draft.origin || !draft.destination} title="Estimate round-trip distance"><Route className="h-4 w-4" /></button>
              </div>
            </Field>
            <Field label="Insurance">
              <select className="input" value={draft.insuranceTier} onChange={set('insuranceTier')}>
                {TIERS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </Field>
          </div>
        </div>

        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Zero-surprise price</h2>
            {pricing && <Badge tone={pricing.multiplier > 1 ? 'amber' : 'green'}>{pricing.multiplier > 1 ? `x${pricing.multiplier} ${pricing.multiplierReason}` : 'standard rate'}</Badge>}
          </div>
          {!validWindow && <p className="text-sm text-amber-700">Return must be after pickup.</p>}
          <ErrorBox error={simError} />
          {pricing ? <PriceBreakdown pricing={pricing} /> : validWindow && <Spinner label="Calculating" />}
        </div>

        {blockers.length > 0 && <ErrorBox>Cannot book: {[...new Set(blockers)].map(titleCase).join(', ')}</ErrorBox>}
        <ErrorBox error={bookError} />

        {created ? (
          <div className="card space-y-3 border-emerald-400">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400"><ShieldCheck className="h-5 w-5" /> Slot held for {created.holdMinutes} minutes · {created.booking.reference}</div>
            {created.evWarning && <ErrorBox>{created.evWarning}</ErrorBox>}
            <div className="flex flex-wrap gap-2">
              <PayButton booking={created.booking} label={`Pay ${fmtINR(created.booking.pricing?.grandTotal)}`} onPaid={() => { dispatch(resetDraft()); navigate('/my-bookings'); }} />
              <Link to="/my-bookings" className="btn-ghost">Pay later</Link>
            </div>
          </div>
        ) : !user ? (
          <Link to="/login" state={{ from: { pathname: `/vehicles/${id}` } }} className="btn-primary w-full">Sign in to book</Link>
        ) : user.role === 'inspector' ? null : (
          <div className="space-y-2">
            {!kycOk && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Your KYC is <b>{user.kycStatus}</b>. Booking needs verified documents. <Link className="font-semibold underline" to="/kyc">Go to KYC</Link></div>}
            <button className="btn-primary w-full !py-3 text-base" onClick={book} disabled={booking || !validWindow || blockers.length > 0 || !pricing}>
              <MapPin className="h-4 w-4" /> {booking ? 'Holding slot...' : 'Reserve & continue to payment'}
            </button>
          </div>
        )}
        {bookError && <span className="sr-only">{errMsg(bookError)}</span>}
      </div>
    </div>
  );
}
