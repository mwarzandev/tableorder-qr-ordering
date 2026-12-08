'use client';
// Promo codes: percent or fixed discounts with minimum order, cap, usage limit and expiry
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';

const empty = { code: '', type: 'PERCENT', value: '', minOrder: '', maxDiscount: '', usageLimit: '', expiresAt: '', active: true };
const num = (v) => (v === '' || v == null ? null : Number(v));

export default function Promos() {
  useRequireAuth(['ADMIN']);
  const { settings } = useAdmin();
  const currency = settings?.currency || 'Rs';
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/promos').then(setList).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function save(e) {
    e.preventDefault();
    setError('');
    const body = {
      code: form.code, type: form.type, value: Number(form.value), minOrder: num(form.minOrder) || 0,
      maxDiscount: form.type === 'PERCENT' ? num(form.maxDiscount) : null, usageLimit: num(form.usageLimit),
      expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null, active: form.active,
    };
    try {
      await api(form.id ? `/promos/${form.id}` : '/promos', { method: form.id ? 'PUT' : 'POST', body });
      setForm(null);
      load();
    } catch (err) { setError(err.message); }
  }

  const describe = (p) => `${p.type === 'PERCENT' ? `${p.value}% off` : `${money(p.value, currency)} off`}${p.minOrder ? ` on ${money(p.minOrder, currency)}+` : ''}${p.maxDiscount ? ` (max ${money(p.maxDiscount, currency)})` : ''}`;
  const expired = (p) => p.expiresAt && new Date(p.expiresAt) < new Date();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Promo codes</h1>
          <p className="text-sm text-stone-500">Guests enter these in the cart. Staff can apply them in New order.</p>
        </div>
        <button className="btn-primary" onClick={() => setForm(empty)}>+ New code</button>
      </div>
      {error && !form && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="card mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Offer</th><th className="px-4 py-3">Used</th><th className="px-4 py-3">Expires</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {list.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-stone-500">No promo codes yet.</td></tr>}
            {list.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-mono font-bold">{p.code}</td>
                <td className="px-4 py-3">{describe(p)}</td>
                <td className="px-4 py-3">{p.usedCount}{p.usageLimit ? ` / ${p.usageLimit}` : ''}</td>
                <td className="px-4 py-3">{p.expiresAt ? new Date(p.expiresAt).toLocaleDateString('en-GB') : '—'}</td>
                <td className="px-4 py-3">
                  <button onClick={() => api(`/promos/${p.id}/active`, { method: 'PATCH', body: { active: !p.active } }).then(load)}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${expired(p) ? 'bg-stone-200 text-stone-600' : p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-500'}`}>
                    {expired(p) ? 'Expired' : p.active ? 'Active' : 'Paused'}
                  </button>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setForm({
                    ...p, value: p.value, minOrder: p.minOrder || '', maxDiscount: p.maxDiscount ?? '', usageLimit: p.usageLimit ?? '',
                    expiresAt: p.expiresAt ? new Date(p.expiresAt).toLocaleDateString('en-CA') : '',
                  })}>Edit</button>
                  <button className="btn-danger ml-2 px-3 py-1.5 text-xs" onClick={() => window.confirm(`Delete ${p.code}?`) && api(`/promos/${p.id}`, { method: 'DELETE' }).then(load)}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={() => setForm(null)}>
          <form onSubmit={save} className="card w-full max-w-md space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{form.id ? 'Edit promo code' : 'New promo code'}</h2>
            <div><label className="label" htmlFor="pc">Code</label><input id="pc" className="input font-mono uppercase" required minLength={3} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="EID20" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="pt">Type</label>
                <select id="pt" className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="PERCENT">Percent %</option><option value="FIXED">Fixed {currency}</option>
                </select>
              </div>
              <div><label className="label" htmlFor="pv">{form.type === 'PERCENT' ? 'Percent' : `Amount (${currency})`}</label><input id="pv" className="input" type="number" min="1" max={form.type === 'PERCENT' ? 100 : undefined} required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
              <div><label className="label" htmlFor="pm">Min order</label><input id="pm" className="input" type="number" min="0" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} placeholder="0" /></div>
              {form.type === 'PERCENT' && <div><label className="label" htmlFor="px">Max discount</label><input id="px" className="input" type="number" min="1" value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })} placeholder="No cap" /></div>}
              <div><label className="label" htmlFor="pu">Usage limit</label><input id="pu" className="input" type="number" min="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="Unlimited" /></div>
              <div><label className="label" htmlFor="pe">Expires on</label><input id="pe" className="input" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary">Save</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
