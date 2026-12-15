import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Car, CalendarCheck, ShieldAlert, Wallet, Timer, UserCheck, Siren, ArrowRightLeft } from 'lucide-react';
import { useGetOverviewQuery, useGetAlertsQuery } from '../../app/apiSlice.js';
import { Spinner, ErrorBox, StatCard, StatusBadge, Badge } from '../../components/ui.jsx';
import AvailabilityTimeline from '../../components/AvailabilityTimeline.jsx';
import { fmtDate, fmtDateTime, fmtINR } from '../../utils/format.js';

export default function Dashboard() {
  const { data, isLoading, error } = useGetOverviewQuery(undefined, { pollingInterval: 60000 });
  const { data: alerts } = useGetAlertsQuery(undefined, { pollingInterval: 60000 });
  if (isLoading) return <Spinner label="Loading command center" />;
  if (error) return <ErrorBox error={error} />;
  const k = data.kpis;
  const late = alerts?.lateRisk || [];
  const docAlerts = alerts?.alerts || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Command center</h1>
          <p className="text-sm text-slate-500">Live fleet health, turnaround and compliance.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard icon={Car} label="Rentable fleet" value={`${k.rentableVehicles}/${k.totalVehicles}`} sub={k.blockedVehicles ? `${k.blockedVehicles} blocked by watchdog` : 'All clear'} tone={k.blockedVehicles ? 'red' : 'slate'} />
        <StatCard icon={Timer} label="Active trips" value={k.activeTrips} sub={`${k.todayBookings} pickups today`} />
        <StatCard icon={UserCheck} label="KYC queue" value={k.pendingKyc} sub={<Link className="underline" to="/ops/kyc">Review now</Link>} />
        <StatCard icon={Wallet} label="Net revenue (30d)" value={fmtINR(k.netRevenue30dRupees)} sub="Payments minus refunds" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Turnaround timeline · next 48h</h2></div>
          <AvailabilityTimeline bookings={data.timeline} />
        </div>

        <div className="card space-y-3">
          <h2 className="flex items-center gap-2 font-bold"><Siren className="h-4 w-4 text-amber-600" /> Late-return risk</h2>
          {late.length === 0 && <p className="text-sm text-slate-500">No active trips at risk.</p>}
          {late.map((a) => (
            <div key={a.bookingId} className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm dark:border-ink-600">
              <div className="flex items-center justify-between"><b>{a.vehicle.name}</b><StatusBadge value={a.level} /></div>
              <div className="text-slate-500">{a.vehicle.plateNumber} · {a.customer.name}{a.customer.phone ? ` · ${a.customer.phone}` : ''}</div>
              <div>{a.minutesToReturn < 0 ? `${Math.abs(a.minutesToReturn)} min overdue` : `Due in ${a.minutesToReturn} min`}</div>
              {a.nextBooking && <div className="text-slate-500">Next pickup {fmtDateTime(a.nextBooking.startsAt)} (slack {a.nextBooking.slackMinutes} min)</div>}
              {a.standbyVehicle && (
                <div className="mt-1 flex items-center gap-1 rounded-lg bg-volt-100 px-2 py-1 text-volt-700 dark:bg-volt-400/10 dark:text-volt-400">
                  <ArrowRightLeft className="h-3.5 w-3.5" /> Standby: {a.standbyVehicle.name} ({a.standbyVehicle.plateNumber})
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-bold">Revenue · last 14 days</h2>
          {data.revenueByDay.length ? (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={data.revenueByDay}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} />
                  <YAxis fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => fmtINR(v)} />
                  <Bar dataKey="revenue" fill="#86b30a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-slate-500">No captured payments in this period yet.</p>}
        </div>

        <div className="card space-y-2">
          <h2 className="flex items-center gap-2 font-bold"><ShieldAlert className="h-4 w-4 text-red-600" /> Document & maintenance alerts</h2>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {docAlerts.length === 0 && <p className="text-sm text-slate-500">Nothing needs attention.</p>}
            {docAlerts.map((a, i) => (
              <div key={`${a.vehicleId}-${a.type}-${i}`} className="rounded-lg border border-slate-200 p-2 text-sm dark:border-ink-600">
                <div className="flex items-center justify-between gap-2"><b>{a.vehicle}</b><StatusBadge value={a.severity} /></div>
                <div className="text-xs text-slate-500">{a.plateNumber}{a.dueDate ? ` · ${fmtDate(a.dueDate)}` : ''}</div>
                <div>{a.message}</div>
              </div>
            ))}
          </div>
          <Link to="/ops/tools" className="inline-block text-sm font-semibold underline">Manage maintenance</Link>
          <Badge tone="slate" className="ml-2"><CalendarCheck className="h-3 w-3" /> auto-blocks bookings</Badge>
        </div>
      </div>
    </div>
  );
}
