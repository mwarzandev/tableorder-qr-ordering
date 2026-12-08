'use client';
// Inventory: ingredient stock, stock in / waste / count, low-stock warnings, history
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { qtyLabel, clock } from '@/lib/format';
import { useAdmin } from '@/lib/admin-context';

const UNITS = { g: 'grams (g)', ml: 'millilitres (ml)', pcs: 'pieces (pcs)' };
const ACTIONS = {
  PURCHASE: { title: 'Stock in', help: 'Amount you bought / received', btn: 'Add to stock' },
  WASTE: { title: 'Record waste', help: 'Amount spoiled, burnt or thrown away', btn: 'Remove from stock' },
  ADJUST: { title: 'Count stock', help: 'What you actually have right now (after counting)', btn: 'Set stock' },
};
const REASON = { PURCHASE: 'Stock in', WASTE: 'Waste', ADJUST: 'Count', ORDER: 'Order', CANCEL: 'Cancelled order', EDIT: 'Order edited' };

export default function Inventory() {
  const { user, subscribe } = useAdmin();
  const isAdmin = user?.role === 'ADMIN';
  const [list, setList] = useState([]);
  const [tab, setTab] = useState('stock');
  const [moves, setMoves] = useState([]);
  const [filter, setFilter] = useState('');
  const [action, setAction] = useState(null); // { ing, reason }
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/inventory/ingredients').then(setList).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe(() => load()), [subscribe, load]);
  useEffect(() => { if (tab === 'history') api('/inventory/movements').then(setMoves).catch((e) => setError(e.message)); }, [tab]);

  async function doAction(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`/inventory/ingredients/${action.ing.id}/stock`, { method: 'POST', body: { reason: action.reason, qty: Number(qty), note } });
      setAction(null); setQty(''); setNote('');
      load();
    } catch (err) { setError(err.message); }
  }

  async function saveIngredient(e) {
    e.preventDefault();
    setError('');
    const body = { name: form.name, unit: form.unit, lowLevel: Number(form.lowLevel) || 0 };
    try {
      if (form.id) await api(`/inventory/ingredients/${form.id}`, { method: 'PUT', body });
      else await api('/inventory/ingredients', { method: 'POST', body: { ...body, stock: Number(form.stock) || 0 } });
      setForm(null);
      load();
    } catch (err) { setError(err.message); }
  }

  const low = list.filter((i) => i.low);
  const shown = list.filter((i) => !filter || (filter === 'low' ? i.low : i.name.toLowerCase().includes(filter.toLowerCase())));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Inventory</h1>
          <p className="text-sm text-stone-500">Stock goes down automatically with every order, using each dish’s recipe (set recipes in Menu).</p>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-xl bg-stone-100 p-1">
            {['stock', 'history'].map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{t}</button>)}
          </div>
          {isAdmin && <button className="btn-primary" onClick={() => setForm({ name: '', unit: 'g', lowLevel: '', stock: '' })}>+ Ingredient</button>}
        </div>
      </div>

      {error && !action && !form && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {low.length > 0 && tab === 'stock' && (
        <button onClick={() => setFilter(filter === 'low' ? '' : 'low')} className="mt-4 w-full rounded-xl bg-red-50 px-4 py-3 text-left text-sm text-red-800 ring-1 ring-red-200">
          ⚠️ <b>{low.length} running low:</b> {low.map((i) => i.name).join(', ')} {filter === 'low' ? '· show all' : '· show only these'}
        </button>
      )}

      {tab === 'stock' ? (
        <>
          <input className="input mt-4 max-w-xs" placeholder="Search ingredient…" value={filter === 'low' ? '' : filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search ingredient" />
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr><th className="px-4 py-3">Ingredient</th><th className="px-4 py-3">In stock</th><th className="px-4 py-3">Alert below</th><th className="px-4 py-3">Used in</th><th className="px-4 py-3" /></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {shown.map((i) => (
                  <tr key={i.id} className={i.low ? 'bg-red-50/50' : ''}>
                    <td className="px-4 py-3 font-semibold">{i.name}</td>
                    <td className="px-4 py-3">
                      <span className={`font-bold ${i.low ? 'text-red-700' : ''}`}>{qtyLabel(i.stock, i.unit)}</span>
                      {i.low && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">{i.stock === 0 ? 'Out' : 'Low'}</span>}
                    </td>
                    <td className="px-4 py-3 text-stone-500">{qtyLabel(i.lowLevel, i.unit)}</td>
                    <td className="max-w-xs px-4 py-3 text-xs text-stone-500">{i.usedIn.length ? i.usedIn.map((d) => d.name).join(', ') : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {isAdmin && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setAction({ ing: i, reason: 'PURCHASE' })}>+ Stock in</button>}
                      <button className="btn-ghost ml-1.5 px-3 py-1.5 text-xs" onClick={() => setAction({ ing: i, reason: 'WASTE' })}>Waste</button>
                      {isAdmin && <button className="btn-ghost ml-1.5 px-3 py-1.5 text-xs" onClick={() => { setAction({ ing: i, reason: 'ADJUST' }); setQty(String(i.stock)); }}>Count</button>}
                      {isAdmin && <button className="btn-ghost ml-1.5 px-3 py-1.5 text-xs" onClick={() => setForm({ ...i })}>Edit</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Ingredient</th><th className="px-4 py-3">Change</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Note</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {moves.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-stone-500">{new Date(m.createdAt).toLocaleDateString('en-GB')} {clock(m.createdAt)}</td>
                  <td className="px-4 py-2.5 font-semibold">{m.ingredient.name}</td>
                  <td className={`px-4 py-2.5 font-bold ${m.change < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{m.change > 0 ? '+' : ''}{qtyLabel(m.change, m.ingredient.unit)}</td>
                  <td className="px-4 py-2.5">{REASON[m.reason] || m.reason}{m.orderId ? ` #${m.orderId}` : ''}</td>
                  <td className="px-4 py-2.5 text-stone-500">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {action && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={() => setAction(null)}>
          <form onSubmit={doAction} className="card w-full max-w-sm space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{ACTIONS[action.reason].title}: {action.ing.name}</h2>
            <p className="text-sm text-stone-500">Now in stock: <b>{qtyLabel(action.ing.stock, action.ing.unit)}</b></p>
            <div>
              <label className="label" htmlFor="aq">{ACTIONS[action.reason].help} ({action.ing.unit})</label>
              <input id="aq" className="input" type="number" min="0" required value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
              {action.ing.unit === 'g' && <p className="mt-1 text-xs text-stone-500">1 kg = 1000 g</p>}
              {action.ing.unit === 'ml' && <p className="mt-1 text-xs text-stone-500">1 litre = 1000 ml</p>}
            </div>
            <div><label className="label" htmlFor="an">Note</label><input id="an" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={action.reason === 'PURCHASE' ? 'Supplier / bill no.' : 'Reason'} /></div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setAction(null)}>Cancel</button><button className="btn-primary">{ACTIONS[action.reason].btn}</button></div>
          </form>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={() => setForm(null)}>
          <form onSubmit={saveIngredient} className="card w-full max-w-sm space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{form.id ? 'Edit ingredient' : 'New ingredient'}</h2>
            <div><label className="label" htmlFor="in">Name</label><input id="in" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <label className="label" htmlFor="iu">Unit</label>
              <select id="iu" className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {Object.entries(UNITS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {!form.id && <div><label className="label" htmlFor="is">Opening stock ({form.unit})</label><input id="is" className="input" type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></div>}
            <div><label className="label" htmlFor="il">Warn me when below ({form.unit})</label><input id="il" className="input" type="number" min="0" value={form.lowLevel} onChange={(e) => setForm({ ...form, lowLevel: e.target.value })} /></div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-between gap-2">
              {form.id ? <button type="button" className="btn-danger" onClick={() => window.confirm(`Delete ${form.name}? It will be removed from all recipes.`) && api(`/inventory/ingredients/${form.id}`, { method: 'DELETE' }).then(() => { setForm(null); load(); })}>Delete</button> : <span />}
              <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary">Save</button></div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
