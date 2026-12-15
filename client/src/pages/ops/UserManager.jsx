import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { KeyRound, Pencil, Plus, Power, Search, Wand2 } from 'lucide-react';
import {
  useGetAdminUsersQuery, useGetAdminBranchesQuery, useCreateUserMutation, useUpdateUserMutation, useResetUserPasswordMutation,
} from '../../app/apiSlice.js';
import { Spinner, ErrorBox, Field, Modal, Badge, StatusBadge } from '../../components/ui.jsx';
import { errMsg, fmtDate } from '../../utils/format.js';

const ROLE_TONE = { admin: 'volt', inspector: 'blue', customer: 'slate' };

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$%';
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(bytes, (n) => chars[n % chars.length]).join('');
}

function PasswordField({ value, onChange, label = 'Password' }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} hint="At least 8 characters. Share it securely with the user.">
      <div className="flex gap-2">
        <input className="input font-mono" type={show ? 'text' : 'password'} required minLength={8} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn-ghost shrink-0" onClick={() => { onChange(generatePassword()); setShow(true); }} title="Generate a strong password"><Wand2 className="h-4 w-4" /></button>
        <button type="button" className="btn-ghost shrink-0 text-xs" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </div>
    </Field>
  );
}

function BranchSelect({ value, onChange, branches }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">No branch</option>
      {branches?.map((b) => <option key={b._id} value={b._id}>{b.name}{b.isActive ? '' : ' (inactive)'}</option>)}
    </select>
  );
}

function CreateUserForm({ branches, onDone }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'inspector', branch: '', password: '' });
  const [create, { isLoading }] = useCreateUserMutation();
  const [error, setError] = useState('');
  const [details, setDetails] = useState([]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setDetails([]);
    const body = { name: f.name, email: f.email, role: f.role, password: f.password };
    if (f.phone.trim()) body.phone = f.phone.trim();
    if (f.branch) body.branch = f.branch;
    try { await create(body).unwrap(); onDone(); } catch (err) { setError(errMsg(err)); setDetails(err?.data?.error?.details || []); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name"><input className="input" required minLength={2} value={f.name} onChange={set('name')} /></Field>
        <Field label="Email"><input className="input" type="email" required value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="input" type="tel" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Role">
          <select className="input" value={f.role} onChange={set('role')}>
            <option value="inspector">Inspector (staff)</option>
            <option value="admin">Admin</option>
            <option value="customer">Customer</option>
          </select>
        </Field>
        <Field label="Branch"><BranchSelect value={f.branch} onChange={(v) => setF({ ...f, branch: v })} branches={branches} /></Field>
      </div>
      <PasswordField value={f.password} onChange={(v) => setF({ ...f, password: v })} />
      <ErrorBox>{error}</ErrorBox>
      {details.map((d) => <div key={`${d.path}${d.message}`} className="text-xs text-red-600">{d.path}: {d.message}</div>)}
      <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Creating...' : 'Create user'}</button>
    </form>
  );
}

function EditUserForm({ user, self, branches, onDone }) {
  const [f, setF] = useState({ name: user.name, phone: user.phone || '', role: user.role, branch: user.branch?.id || '', isActive: user.isActive });
  const [update, { isLoading }] = useUpdateUserMutation();
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const body = { id: user.id, name: f.name, role: f.role, branch: f.branch || null, isActive: f.isActive };
    if (f.phone.trim()) body.phone = f.phone.trim();
    try { await update(body).unwrap(); onDone(); } catch (err) { setError(errMsg(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="text-sm text-slate-500">{user.email}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name"><input className="input" required minLength={2} value={f.name} onChange={set('name')} /></Field>
        <Field label="Phone"><input className="input" type="tel" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Role" hint={self ? 'You cannot change your own role.' : 'Changing a role signs the user out of all devices.'}>
          <select className="input" value={f.role} onChange={set('role')} disabled={self}>
            <option value="customer">Customer</option>
            <option value="inspector">Inspector (staff)</option>
            <option value="admin">Admin</option>
          </select>
        </Field>
        <Field label="Branch"><BranchSelect value={f.branch} onChange={(v) => setF({ ...f, branch: v })} branches={branches} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.isActive} disabled={self} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />
        Account active {self && <span className="text-xs text-slate-500">(you cannot deactivate yourself)</span>}
      </label>
      <ErrorBox>{error}</ErrorBox>
      <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Saving...' : 'Save changes'}</button>
    </form>
  );
}

function ResetPasswordForm({ user, onDone }) {
  const [password, setPassword] = useState('');
  const [reset, { isLoading }] = useResetUserPasswordMutation();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try { await reset({ id: user.id, password }).unwrap(); setDone(true); } catch (err) { setError(errMsg(err)); }
  };

  if (done) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          Password updated and {user.name} was signed out of all devices. Share the new password securely.
        </div>
        <button className="btn-primary w-full" onClick={onDone}>Done</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="text-sm text-slate-500">Set a new password for <b>{user.name}</b> ({user.email}).</div>
      <PasswordField label="New password" value={password} onChange={setPassword} />
      <ErrorBox>{error}</ErrorBox>
      <button className="btn-primary w-full" disabled={isLoading}>{isLoading ? 'Saving...' : 'Reset password'}</button>
    </form>
  );
}

export default function UserManager() {
  const me = useSelector((s) => s.auth.user);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const params = { ...(role && { role }), ...(status && { status }), ...(q && { q }) };
  const { data, isLoading, isFetching, error } = useGetAdminUsersQuery(params);
  const { data: bd } = useGetAdminBranchesQuery();
  const [update] = useUpdateUserMutation();
  const [modal, setModal] = useState(null); // { kind: 'create' | 'edit' | 'password', user? }
  const [actionError, setActionError] = useState('');

  const toggleActive = async (u) => {
    const next = !u.isActive;
    if (!window.confirm(next ? `Reactivate ${u.name}?` : `Deactivate ${u.name}? They will be signed out and cannot log in.`)) return;
    setActionError('');
    try { await update({ id: u.id, isActive: next }).unwrap(); } catch (e) { setActionError(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Users</h1>
          <p className="text-sm text-slate-500">Create staff accounts, change roles and branches, deactivate accounts or reset passwords.</p>
        </div>
        <button className="btn-primary" onClick={() => setModal({ kind: 'create' })}><Plus className="h-4 w-4" /> Add user</button>
      </div>

      <div className="card grid gap-3 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option><option value="admin">Admins</option><option value="inspector">Inspectors</option><option value="customer">Customers</option>
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </div>

      <ErrorBox error={error} />
      <ErrorBox>{actionError}</ErrorBox>

      {isLoading ? <Spinner /> : (
        <div className={`card overflow-x-auto !p-0 ${isFetching ? 'opacity-70' : ''}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-ink-600">
              <tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Branch</th><th className="p-3">KYC</th><th className="p-3">Status</th><th className="p-3">Joined</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {data?.users.map((u) => {
                const self = String(u.id) === String(me?.id);
                return (
                  <tr key={u.id} className={`border-b border-slate-100 align-middle dark:border-ink-700 ${u.isActive ? '' : 'opacity-60'}`}>
                    <td className="p-3"><div className="font-semibold">{u.name} {self && <Badge tone="slate">you</Badge>}</div><div className="text-xs text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''}</div></td>
                    <td className="p-3"><Badge tone={ROLE_TONE[u.role]}>{u.role}</Badge></td>
                    <td className="p-3">{u.branch?.name || <span className="text-slate-400">-</span>}</td>
                    <td className="p-3">{u.role === 'customer' ? <StatusBadge value={u.kycStatus} /> : <span className="text-slate-400">-</span>}</td>
                    <td className="p-3"><Badge tone={u.isActive ? 'green' : 'slate'}>{u.isActive ? 'Active' : 'Inactive'}</Badge></td>
                    <td className="p-3 whitespace-nowrap text-xs text-slate-500">{fmtDate(u.createdAt)}</td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1.5">
                        <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'edit', user: u })}><Pencil className="h-4 w-4" /> Edit</button>
                        <button className="btn-ghost !py-1" onClick={() => setModal({ kind: 'password', user: u })}><KeyRound className="h-4 w-4" /> Password</button>
                        {!self && <button className="btn-ghost !py-1" onClick={() => toggleActive(u)}><Power className="h-4 w-4" /> {u.isActive ? 'Deactivate' : 'Activate'}</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!data?.users.length && <div className="p-6 text-center text-slate-500">No users match.</div>}
        </div>
      )}

      <Modal open={modal?.kind === 'create'} onClose={() => setModal(null)} title="Add user">
        {modal?.kind === 'create' && <CreateUserForm branches={bd?.branches} onDone={() => setModal(null)} />}
      </Modal>
      <Modal open={modal?.kind === 'edit'} onClose={() => setModal(null)} title={`Edit ${modal?.user?.name || ''}`}>
        {modal?.kind === 'edit' && <EditUserForm key={modal.user.id} user={modal.user} self={String(modal.user.id) === String(me?.id)} branches={bd?.branches} onDone={() => setModal(null)} />}
      </Modal>
      <Modal open={modal?.kind === 'password'} onClose={() => setModal(null)} title="Reset password">
        {modal?.kind === 'password' && <ResetPasswordForm key={modal.user.id} user={modal.user} onDone={() => setModal(null)} />}
      </Modal>
    </div>
  );
}
