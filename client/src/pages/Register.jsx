import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useRegisterMutation } from '../app/apiSlice.js';
import { setCredentials } from '../features/auth/authSlice.js';
import { ErrorBox, Field } from '../components/ui.jsx';

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [register, { isLoading, error }] = useRegisterMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { ...form, phone: form.phone || undefined };
      dispatch(setCredentials(await register(body).unwrap()));
      navigate('/kyc', { replace: true });
    } catch { /* shown via ErrorBox */ }
  };

  const details = error?.data?.error?.details;
  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={submit} className="card space-y-3">
        <h1 className="text-2xl font-extrabold">Create your account</h1>
        <Field label="Full name"><input className="input" required minLength={2} value={form.name} onChange={set('name')} /></Field>
        <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="input" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Password" hint="At least 8 characters"><input className="input" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} /></Field>
        <ErrorBox error={error} />
        {details?.map((d) => <div key={d.path} className="text-xs text-red-600">{d.path}: {d.message}</div>)}
        <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Creating...' : 'Create account'}</button>
        <p className="text-sm text-slate-500">Already registered? <Link className="font-semibold underline" to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
