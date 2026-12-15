import { Loader2, AlertTriangle, X } from 'lucide-react';
import { titleCase } from '../utils/format.js';

export const Spinner = ({ label = 'Loading' }) => (
  <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500" role="status">
    <Loader2 className="h-4 w-4 animate-spin" /> {label}...
  </div>
);

export const ErrorBox = ({ error, children }) => {
  const msg = children || error?.data?.error?.message || error?.error || (typeof error === 'string' ? error : null);
  if (!msg) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{msg}</span>
    </div>
  );
};

const TONES = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  blue: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-ink-700 dark:text-slate-300',
  volt: 'bg-volt-100 text-volt-700 dark:bg-volt-400/20 dark:text-volt-400',
};

export const Badge = ({ tone = 'slate', children, className = '' }) => (
  <span className={`badge ${TONES[tone]} ${className}`}>{children}</span>
);

const STATUS_TONE = {
  pending: 'amber', confirmed: 'blue', active: 'volt', completed: 'green', cancelled: 'slate', expired: 'slate',
  unpaid: 'amber', paid: 'green', partially_refunded: 'blue', refunded: 'slate', failed: 'red',
  held: 'amber', released: 'green', deducted: 'red',
  verified: 'green', rejected: 'red', none: 'slate',
  critical: 'red', high: 'amber', medium: 'blue', overdue: 'red', watch: 'amber',
};
export const StatusBadge = ({ value }) => <Badge tone={STATUS_TONE[value] || 'slate'}>{titleCase(String(value))}</Badge>;

export const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);

export const StatCard = ({ icon: Icon, label, value, sub, tone = 'slate' }) => (
  <div className="card flex flex-col justify-between">
    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
      <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
      {Icon && <Icon className="h-4 w-4" />}
    </div>
    <div className="mt-3 text-3xl font-extrabold tracking-tight">{value}</div>
    {sub && <div className={`mt-1 text-xs ${tone === 'red' ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}>{sub}</div>}
  </div>
);

export function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-ink-800 sm:rounded-2xl ${wide ? 'max-w-5xl' : 'max-w-lg'}`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-bold">{title}</h3>
          <button className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
