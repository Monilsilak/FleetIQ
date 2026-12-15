import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, ClipboardCheck, XCircle } from 'lucide-react';
import { useGetBookingsQuery, useCancelBookingMutation, useGetPaymentsQuery } from '../app/apiSlice.js';
import PayButton from '../components/PayButton.jsx';
import PriceBreakdown from '../components/PriceBreakdown.jsx';
import InspectionCompare from '../components/InspectionCompare.jsx';
import { Spinner, ErrorBox, StatusBadge, Modal } from '../components/ui.jsx';
import { fmtDateTime, fmtINR, errMsg } from '../utils/format.js';

function Receipt_({ booking }) {
  const { data } = useGetPaymentsQuery(booking._id);
  return (
    <div className="space-y-4">
      <div className="text-sm text-slate-500">{booking.reference} · {fmtDateTime(booking.startAt)} → {fmtDateTime(booking.endAt)}</div>
      <PriceBreakdown pricing={booking.pricing} />
      <div className="flex flex-wrap gap-2 text-sm">
        <span>Payment: <StatusBadge value={booking.paymentStatus} /></span>
        <span>Deposit: <StatusBadge value={booking.depositStatus} /></span>
      </div>
      {booking.depositDeductedAmount > 0 && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          {fmtINR(booking.depositDeductedAmount)} deducted from your deposit: {booking.deductionReason}
        </div>
      )}
      {data?.transactions?.length > 0 && (
        <div>
          <div className="label">Transactions</div>
          <ul className="space-y-1 text-sm">
            {data.transactions.map((t) => (
              <li key={t._id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-ink-600">
                <span>{t.kind === 'refund' ? 'Refund' : 'Payment'} {t.simulated && <span className="text-xs text-amber-600">(test)</span>}</span>
                <span className="tabular-nums">{t.kind === 'refund' ? '-' : ''}{fmtINR(t.amountPaise / 100)}</span>
                <StatusBadge value={t.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function MyBookings() {
  const { data, isLoading, error } = useGetBookingsQuery({});
  const [cancel, { isLoading: cancelling }] = useCancelBookingMutation();
  const [receipt, setReceipt] = useState(null);
  const [report, setReport] = useState(null);
  const [actionError, setActionError] = useState('');

  const onCancel = async (b) => {
    if (!window.confirm('Cancel this booking? Any payment will be refunded.')) return;
    setActionError('');
    try { await cancel(b._id).unwrap(); } catch (e) { setActionError(errMsg(e)); }
  };

  if (isLoading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold tracking-tight">My trips</h1>
      <ErrorBox error={error} />
      <ErrorBox>{actionError}</ErrorBox>
      {data?.bookings.length === 0 && <div className="card text-center text-slate-500">No trips yet. <Link to="/" className="font-semibold underline">Browse vehicles</Link></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {data?.bookings.map((b) => {
          const payable = ['pending', 'expired'].includes(b.status) && b.paymentStatus !== 'paid';
          const cancellable = ['pending', 'confirmed'].includes(b.status);
          return (
            <div key={b._id} className="card space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold">{b.vehicle?.make} {b.vehicle?.model}</div>
                  <div className="text-xs text-slate-500">{b.reference} · {b.vehicle?.plateNumber}</div>
                </div>
                <div className="flex gap-1.5"><StatusBadge value={b.status} /><StatusBadge value={b.paymentStatus} /></div>
              </div>
              <div className="text-sm text-slate-600 dark:text-slate-300">{fmtDateTime(b.startAt)} → {fmtDateTime(b.endAt)}</div>
              <div className="flex items-center justify-between text-sm">
                <span>Total incl. deposit</span><span className="font-bold">{fmtINR(b.pricing?.grandTotal)}</span>
              </div>
              {b.status === 'pending' && b.holdExpiresAt && <div className="text-xs text-amber-700 dark:text-amber-400">Slot held until {fmtDateTime(b.holdExpiresAt)}</div>}
              <div className="flex flex-wrap gap-2">
                {payable && <PayButton booking={b} label={`Pay ${fmtINR(b.pricing?.grandTotal)}`} />}
                <button className="btn-ghost" onClick={() => setReceipt(b)}><Receipt className="h-4 w-4" /> Receipt</button>
                {['active', 'completed'].includes(b.status) && <button className="btn-ghost" onClick={() => setReport(b)}><ClipboardCheck className="h-4 w-4" /> Handover report</button>}
                {cancellable && <button className="btn-ghost text-red-600" disabled={cancelling} onClick={() => onCancel(b)}><XCircle className="h-4 w-4" /> Cancel</button>}
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={!!receipt} onClose={() => setReceipt(null)} title="Booking receipt">{receipt && <Receipt_ booking={receipt} />}</Modal>
      <Modal open={!!report} onClose={() => setReport(null)} title="360° handover report" wide>{report && <InspectionCompare bookingId={report._id} />}</Modal>
    </div>
  );
}
