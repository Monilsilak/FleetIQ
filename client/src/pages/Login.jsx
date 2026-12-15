import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useLoginMutation } from '../app/apiSlice.js';
import { setCredentials } from '../features/auth/authSlice.js';
import { ErrorBox, Field } from '../components/ui.jsx';

const DEMOS = [
  ['Customer', 'customer@fleet.test', 'Customer@123'],
  ['Inspector', 'inspector@fleet.test', 'Inspector@123'],
  ['Admin', 'admin@fleet.test', 'Admin@123'],
];

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [login, { isLoading, error }] = useLoginMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const submit = async (e) => {
    e.preventDefault();
    try {
      const data = await login(form).unwrap();
      dispatch(setCredentials(data));
      const staff = ['admin', 'inspector'].includes(data.user.role);
      navigate(location.state?.from?.pathname || (staff ? '/ops' : '/'), { replace: true });
    } catch { /* shown via ErrorBox */ }
  };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-extrabold">Welcome back</h1>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Email"><input className="input" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <ErrorBox error={error} />
          <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Signing in...' : 'Sign in'}</button>
        </form>
        <p className="text-sm text-slate-500">New here? <Link className="font-semibold underline" to="/register">Create an account</Link></p>
      </div>
      {/* <div className="card text-sm">
        <div className="mb-2 font-semibold">Demo accounts (after <code>npm run seed</code>)</div>
        <div className="flex flex-wrap gap-2">
          {DEMOS.map(([role, email, password]) => (
            <button key={role} type="button" className="btn-ghost !py-1" onClick={() => setForm({ email, password })}>{role}</button>
          ))}
        </div>
      </div> */}
    </div>
  );
}
