import { fmtINR } from '../utils/format.js';

/** Itemised "zero-surprise" breakdown. Uses the backend-computed `pricing` object. */
export default function PriceBreakdown({ pricing }) {
  if (!pricing) return null;
  const lines = pricing.lines || [];
  const deposit = lines.find((l) => l.label.startsWith('Refundable'));
  const rental = lines.filter((l) => l !== deposit);
  return (
    <div className="space-y-2 text-sm">
      {rental.map((l) => (
        <div key={l.label} className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300">{l.label}</span>
          <span className="font-medium tabular-nums">{fmtINR(l.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between border-t border-slate-200 pt-2 font-bold dark:border-ink-600">
        <span>Rental total (incl. GST)</span>
        <span className="tabular-nums">{fmtINR(pricing.totalPayable)}</span>
      </div>
      {deposit && (
        <div className="flex justify-between rounded-lg bg-volt-100 px-3 py-2 text-volt-700 dark:bg-volt-400/10 dark:text-volt-400">
          <span>{deposit.label} (returned after inspection)</span>
          <span className="font-semibold tabular-nums">{fmtINR(deposit.amount)}</span>
        </div>
      )}
      <div className="flex justify-between text-base font-extrabold">
        <span>Pay now</span>
        <span className="tabular-nums">{fmtINR(pricing.grandTotal)}</span>
      </div>
    </div>
  );
}
