import { useState } from 'react';
import { Check, X, FileText } from 'lucide-react';
import { useStore } from 'react-redux';
import { openProtectedFile } from '../../utils/openProtectedFile.js';
import { useGetKycQueueQuery, useReviewKycMutation } from '../../app/apiSlice.js';
import { Spinner, ErrorBox } from '../../components/ui.jsx';
import { fmtDate, errMsg, titleCase } from '../../utils/format.js';

export default function KycQueue() {
  const { data, isLoading, error } = useGetKycQueueQuery();
  const [review, { isLoading: busy }] = useReviewKycMutation();
  const [reasons, setReasons] = useState({});
  const [err, setErr] = useState('');
  const store = useStore();

  const view = async (userId, docId) => {
    setErr('');
    try { await openProtectedFile(store, `/kyc/${userId}/documents/${docId}/file`); } catch (e) { setErr(e.message); }
  };

  const decide = async (userId, decision) => {
    setErr('');
    try { await review({ userId, decision, reason: reasons[userId] || undefined }).unwrap(); } catch (e) { setErr(errMsg(e)); }
  };

  if (isLoading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold tracking-tight">KYC review queue</h1>
      <ErrorBox error={error} />
      <ErrorBox>{err}</ErrorBox>
      {data?.queue.length === 0 && <div className="card text-center text-slate-500">Queue is empty. Nice.</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {data?.queue.map((u) => (
          <div key={u._id} className="card space-y-3">
            <div><div className="font-bold">{u.name}</div><div className="text-xs text-slate-500">{u.email} {u.phone && `· ${u.phone}`}</div></div>
            {u.kyc.documents.map((d) => {
              const expired = d.expiryDate && new Date(d.expiryDate) <= new Date();
              return (
                <div key={d._id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm dark:border-ink-600">
                  <div><div className="font-semibold">{titleCase(d.type)}</div><div className="text-xs text-slate-500">{d.number} · expires <span className={expired ? 'font-bold text-red-600' : ''}>{fmtDate(d.expiryDate)}</span></div></div>
                  <button type="button" className="btn-ghost !py-1" onClick={() => view(u._id, d._id)}><FileText className="h-4 w-4" /> View</button>
                </div>
              );
            })}
            <input className="input" placeholder="Rejection reason (required to reject)" value={reasons[u._id] || ''} onChange={(e) => setReasons({ ...reasons, [u._id]: e.target.value })} />
            <div className="flex gap-2">
              <button className="btn-primary flex-1" disabled={busy} onClick={() => decide(u._id, 'verified')}><Check className="h-4 w-4" /> Approve</button>
              <button className="btn-danger flex-1" disabled={busy} onClick={() => decide(u._id, 'rejected')}><X className="h-4 w-4" /> Reject</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
