import { useState } from 'react';
import { ShieldCheck, Upload } from 'lucide-react';
import { useGetMyKycQuery, useUploadKycMutation } from '../app/apiSlice.js';
import { Spinner, ErrorBox, Field, StatusBadge } from '../components/ui.jsx';
import { fmtDate, errMsg } from '../utils/format.js';
import { compressImage } from '../utils/image.js';

export default function Kyc() {
  const { data, isLoading } = useGetMyKycQuery();
  const [upload, { isLoading: uploading }] = useUploadKycMutation();
  const [form, setForm] = useState({ licenseNumber: '', licenseExpiry: '', idNumber: '', idExpiry: '' });
  const [files, setFiles] = useState({ license: null, idProof: null });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (isLoading) return <Spinner />;
  const kyc = data?.kyc;
  const locked = kyc?.status === 'pending' || kyc?.status === 'verified';

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!files.license || !files.idProof) return setError('Please attach both documents.');
    const fd = new FormData();
    fd.append('licenseNumber', form.licenseNumber);
    fd.append('licenseExpiry', form.licenseExpiry);
    fd.append('idNumber', form.idNumber);
    if (form.idExpiry) fd.append('idExpiry', form.idExpiry);
    try {
      // Shrink photos in the browser first (PDFs are sent as-is).
      const prep = (f) => (f.type === 'application/pdf' ? f : compressImage(f, { maxDim: 2000, quality: 0.85 }));
      fd.append('license', await prep(files.license));
      fd.append('idProof', await prep(files.idProof));
      await upload(fd).unwrap();
    } catch (err) { setError(errMsg(err)); }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-3xl font-extrabold tracking-tight">Verify once, rent anywhere</h1>
      <div className="card flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5" /> KYC status</div>
        <StatusBadge value={kyc?.status || 'none'} />
      </div>
      {kyc?.status === 'rejected' && <ErrorBox>Rejected: {kyc.rejectionReason}. Please upload corrected documents.</ErrorBox>}
      {kyc?.documents?.length > 0 && (
        <div className="card space-y-1 text-sm">
          {kyc.documents.map((d) => (
            <div key={d._id} className="flex justify-between"><span>{d.type.replace('_', ' ')} · {d.number}</span><span className="text-slate-500">expires {fmtDate(d.expiryDate)}</span></div>
          ))}
        </div>
      )}
      {kyc?.status === 'pending' && <div className="card text-sm text-slate-600 dark:text-slate-300">Your documents are in the review queue. You can book as soon as they are verified.</div>}
      {!locked && (
        <form onSubmit={submit} className="card space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Licence number"><input className="input" required value={form.licenseNumber} onChange={set('licenseNumber')} /></Field>
            <Field label="Licence expiry"><input type="date" className="input" required value={form.licenseExpiry} onChange={set('licenseExpiry')} /></Field>
            <Field label="ID proof number"><input className="input" required value={form.idNumber} onChange={set('idNumber')} /></Field>
            <Field label="ID expiry (if any)"><input type="date" className="input" value={form.idExpiry} onChange={set('idExpiry')} /></Field>
            <Field label="Licence photo / PDF"><input type="file" accept="image/*,application/pdf" className="input" onChange={(e) => setFiles({ ...files, license: e.target.files[0] })} /></Field>
            <Field label="ID proof photo / PDF"><input type="file" accept="image/*,application/pdf" className="input" onChange={(e) => setFiles({ ...files, idProof: e.target.files[0] })} /></Field>
          </div>
          <ErrorBox>{error}</ErrorBox>
          <button className="btn-primary w-full" disabled={uploading}><Upload className="h-4 w-4" /> {uploading ? 'Uploading...' : 'Submit for verification'}</button>
        </form>
      )}
    </div>
  );
}
