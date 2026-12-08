'use client';
// Owner creates logins for kitchen and waiters
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';

const ROLE_INFO = {
  ADMIN: 'Everything: dashboard, menu, staff, settings',
  KITCHEN: 'Kitchen screen and out-of-stock only',
  WAITER: 'Orders, bills and tables',
};
const empty = { name: '', email: '', password: '', role: 'KITCHEN' };

export default function Staff() {
  const me = useRequireAuth(['ADMIN']);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(() => api('/auth/users').then(setUsers).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    setError(''); setOk('');
    try {
      await api('/auth/users', { method: 'POST', body: form });
      setOk(`${form.name} can now log in with ${form.email}`);
      setForm(empty);
      load();
    } catch (err) { setError(err.message); }
  }

  async function remove(u) {
    if (!window.confirm(`Remove ${u.name}?`)) return;
    try { await api(`/auth/users/${u.id}`, { method: 'DELETE' }); load(); } catch (err) { setError(err.message); }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <h1 className="text-2xl font-extrabold">Staff</h1>
        <div className="card mt-5 divide-y divide-stone-100">
          {users.map((u) => (
            <div key={u.id} className="flex items-center justify-between px-5 py-3.5">
              <div>
                <p className="font-semibold">{u.name} {u.id === me?.id && <span className="text-xs text-stone-400">(you)</span>}</p>
                <p className="text-sm text-stone-500">{u.email}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold">{u.role}</span>
                {u.id !== me?.id && <button onClick={() => remove(u)} className="btn-danger px-3 py-1.5 text-xs">Remove</button>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <form onSubmit={add} className="card h-fit space-y-4 p-6">
        <h2 className="text-lg font-bold">Add staff member</h2>
        <div><label className="label" htmlFor="sn">Name</label><input id="sn" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div><label className="label" htmlFor="se">Email</label><input id="se" className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><label className="label" htmlFor="sp">Password</label><input id="sp" className="input" type="text" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        <div>
          <label className="label" htmlFor="sr">Role</label>
          <select id="sr" className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {Object.keys(ROLE_INFO).map((r) => <option key={r} value={r}>{r.toLowerCase()}</option>)}
          </select>
          <p className="mt-1.5 text-xs text-stone-500">{ROLE_INFO[form.role]}</p>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{ok}</p>}
        <button className="btn-primary w-full">Add</button>
      </form>
    </div>
  );
}
