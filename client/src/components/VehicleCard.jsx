import { Link } from 'react-router-dom';
import { Zap, Fuel, Users, Gauge, Ban, BatteryCharging, Car } from 'lucide-react';
import { Badge } from './ui.jsx';
import { fmtINR, titleCase } from '../utils/format.js';

export default function VehicleCard({ v, windowChecked }) {
  const ev = v.fuelType === 'EV';
  return (
    <Link to={`/vehicles/${v._id}`} className="card group flex flex-col overflow-hidden !p-0 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative grid h-36 place-items-center bg-gradient-to-br from-ink-800 to-ink-600 text-white">
        {v.imageUrl ? <img src={v.imageUrl} alt={`${v.make} ${v.model}`} className="h-full w-full object-cover" /> : <Car className="h-14 w-14 opacity-70" />}
        <div className="absolute left-3 top-3 flex gap-1.5">
          {ev ? <Badge tone="volt"><Zap className="h-3 w-3" /> EV</Badge> : <Badge tone="slate"><Fuel className="h-3 w-3" /> {v.fuelType}</Badge>}
          {windowChecked ? <Badge tone="green">Available</Badge> : v.rentable ? null : <Badge tone="red"><Ban className="h-3 w-3" /> Unavailable</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div>
          <div className="font-bold">{v.make} {v.model}</div>
          <div className="text-xs text-slate-500">{v.plateNumber} · {v.branch?.name || ''}</div>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{v.seats}</span>
          <span className="inline-flex items-center gap-1"><Gauge className="h-3.5 w-3.5" />{titleCase(v.category)}</span>
          {ev && <span className="inline-flex items-center gap-1"><BatteryCharging className="h-3.5 w-3.5" />{v.currentChargePercent}% · {v.estimatedRangeKm} km</span>}
        </div>
        {!v.rentable && !windowChecked && (
          <div className="text-xs text-red-600 dark:text-red-400">{v.blockers.map(titleCase).join(', ')}</div>
        )}
        <div className="mt-auto flex items-end justify-between pt-1">
          <div>
            <span className="text-lg font-extrabold">{fmtINR(v.dailyRate)}</span>
            <span className="text-xs text-slate-500"> / day</span>
          </div>
          <span className="text-xs text-slate-500">{fmtINR(v.hourlyRate)}/hr</span>
        </div>
      </div>
    </Link>
  );
}
