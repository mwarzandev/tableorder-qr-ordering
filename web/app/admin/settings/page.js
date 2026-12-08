'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';

const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const defaultHours = () => Object.fromEntries(DAYS.map(([d]) => [d, { open: '12:00', close: '23:30', closed: false }]));

function Section({ title, hint, children }) {
  return (
    <section className="card space-y-4 p-6">
      <div><h2 className="text-lg font-bold">{title}</h2>{hint && <p className="text-sm text-stone-500">{hint}</p>}</div>
      {children}
    </section>
  );
}

function Areas({ currency }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ name: '', fee: '', minOrder: '' });
  const [error, setError] = useState('');
  const load = useCallback(() => api('/menu/areas').then(setList).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  async function add(e) {
    e.preventDefault();
    setError('');
    try { await api('/menu/areas', { method: 'POST', body: { name: form.name, fee: Number(form.fee) || 0, minOrder: Number(form.minOrder) || 0 } }); setForm({ name: '', fee: '', minOrder: '' }); load(); } catch (err) { setError(err.message); }
  }
  return (
    <>
      <ul className="divide-y divide-stone-100 text-sm">
        {list.length === 0 && <li className="py-2 text-stone-500">No areas: the default delivery fee and minimum order above are used everywhere.</li>}
        {list.map((a) => (
          <li key={a.id} className="flex items-center justify-between py-2">
            <span className={a.active ? '' : 'text-stone-400 line-through'}><b>{a.name}</b> · fee {money(a.fee, currency)} · min {money(a.minOrder, currency)}</span>
            <span className="flex gap-2">
              <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => api(`/menu/areas/${a.id}`, { method: 'PUT', body: { name: a.name, fee: a.fee, minOrder: a.minOrder, active: !a.active } }).then(load)}>{a.active ? 'Pause' : 'Resume'}</button>
              <button type="button" className="btn-danger px-3 py-1 text-xs" onClick={() => window.confirm(`Remove ${a.name}?`) && api(`/menu/areas/${a.id}`, { method: 'DELETE' }).then(load)}>✕</button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input className="input flex-1" required minLength={2} placeholder="Area name (e.g. DHA)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Area name" />
        <input className="input w-24" type="number" min="0" placeholder="Fee" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} aria-label="Fee" />
        <input className="input w-28" type="number" min="0" placeholder="Min order" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} aria-label="Minimum order" />
        <button className="btn-dark">Add area</button>
      </form>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </>
  );
}

export default function Settings() {
  useRequireAuth(['ADMIN']);
  const { settings, setSettings } = useAdmin();
  const [form, setForm] = useState(null);
  const [modes, setModes] = useState({});
  const [msg, setMsg] = useState('');

  useEffect(() => { if (settings && !form) setForm({ ...settings, useHours: !!settings.openingHours, openingHours: settings.openingHours || defaultHours() }); }, [settings, form]);
  useEffect(() => { api('/public/config', { auth: false }).then((c) => setModes(c.payments)).catch(() => {}); }, []);
  if (!form) return <p className="text-stone-500">Loading…</p>;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setDay = (d, patch) => setForm({ ...form, openingHours: { ...form.openingHours, [d]: { ...form.openingHours[d], ...patch } } });

  async function save(e) {
    e.preventDefault();
    try {
      const updated = await api('/menu/settings', {
        method: 'PUT',
        body: {
          name: form.name, nameUr: form.nameUr, currency: form.currency, taxPercent: Number(form.taxPercent), phone: form.phone, address: form.address,
          takeawayEnabled: form.takeawayEnabled, deliveryEnabled: form.deliveryEnabled,
          deliveryFee: Number(form.deliveryFee) || 0, minDeliveryOrder: Number(form.minDeliveryOrder) || 0,
          onlinePaused: form.onlinePaused, openingHours: form.useHours ? form.openingHours : null,
          loyaltyEnabled: form.loyaltyEnabled, pointsPer100: Number(form.pointsPer100) || 0, minRedeem: Number(form.minRedeem) || 1,
          googleReviewUrl: form.googleReviewUrl.trim(), taxAuthority: form.taxAuthority, ntn: form.ntn, strn: form.strn, posId: form.posId, receiptFooter: form.receiptFooter,
        },
      });
      setSettings(updated);
      setMsg('Saved ✓');
    } catch (err) { setMsg(err.message); }
    setTimeout(() => setMsg(''), 3000);
  }

  const c = form.currency;
  return (
    <form onSubmit={save} className="max-w-5xl space-y-5">
      <div className="sticky top-14 z-10 flex items-center justify-between rounded-xl bg-stone-50/95 py-2 backdrop-blur">
        <h1 className="text-2xl font-extrabold">Settings</h1>
        <span className="flex items-center gap-3">{msg && <span className="text-sm font-semibold text-emerald-700">{msg}</span>}<button className="btn-primary">Save all</button></span>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Restaurant">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="rn">Name</label><input id="rn" className="input" required value={form.name} onChange={set('name')} /></div>
            <div><label className="label" htmlFor="ru">Name in Urdu</label><input id="ru" className="input text-right" dir="rtl" value={form.nameUr} onChange={set('nameUr')} /></div>
            <div><label className="label" htmlFor="rp">Phone</label><input id="rp" className="input" value={form.phone} onChange={set('phone')} /></div>
            <div><label className="label" htmlFor="cur">Currency</label><input id="cur" className="input" required value={form.currency} onChange={set('currency')} /></div>
          </div>
          <div><label className="label" htmlFor="ra">Address (printed on bills)</label><input id="ra" className="input" value={form.address} onChange={set('address')} /></div>
        </Section>

        <Section title="Tax & receipts" hint="Shown on every bill. Ready for FBR / provincial tax integration: invoice numbers and day closing are already in place.">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ta">Tax authority</label>
              <select id="ta" className="input" value={form.taxAuthority} onChange={set('taxAuthority')}>
                <option value="">None</option><option value="FBR">FBR</option><option value="SRB">SRB (Sindh)</option><option value="PRA">PRA (Punjab)</option><option value="KPRA">KPRA (KP)</option><option value="BRA">BRA (Balochistan)</option>
              </select>
            </div>
            <div><label className="label" htmlFor="tax">Sales tax %</label><input id="tax" className="input" type="number" min="0" max="100" step="0.5" value={form.taxPercent} onChange={set('taxPercent')} /></div>
            <div><label className="label" htmlFor="ntn">NTN</label><input id="ntn" className="input" value={form.ntn} onChange={set('ntn')} /></div>
            <div><label className="label" htmlFor="strn">STRN</label><input id="strn" className="input" value={form.strn} onChange={set('strn')} /></div>
            <div><label className="label" htmlFor="pos">POS ID</label><input id="pos" className="input" value={form.posId} onChange={set('posId')} /></div>
          </div>
          <div><label className="label" htmlFor="rf">Receipt footer</label><input id="rf" className="input" value={form.receiptFooter} onChange={set('receiptFooter')} /></div>
          <p className="text-xs text-stone-500">Real-time invoice reporting to FBR / PRA / SRB needs your registration with them and their integration credentials. Ask your tax consultant which rules apply to you.</p>
        </Section>

        <Section title="Online orders" hint={<>Ordering page: <Link href="/order" className="font-semibold text-brand-600" target="_blank">/order</Link></>}>
          <label className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold ${form.onlinePaused ? 'bg-amber-100 text-amber-900' : 'bg-stone-50'}`}>
            <span>⏸ Pause online orders now (busy kitchen, rain, etc.)</span>
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={form.onlinePaused} onChange={set('onlinePaused')} />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={form.takeawayEnabled} onChange={set('takeawayEnabled')} /> Accept takeaway</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={form.deliveryEnabled} onChange={set('deliveryEnabled')} /> Accept delivery</label>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="df">Default delivery fee</label><input id="df" className="input" type="number" min="0" value={form.deliveryFee} onChange={set('deliveryFee')} /></div>
            <div><label className="label" htmlFor="mo">Default min. order</label><input id="mo" className="input" type="number" min="0" value={form.minDeliveryOrder} onChange={set('minDeliveryOrder')} /></div>
          </div>
        </Section>

        <Section title="Opening hours" hint="Online orders are only accepted while open. Closing after midnight (e.g. 2:00) is fine.">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={form.useHours} onChange={set('useHours')} /> Use opening hours</label>
          {form.useHours && DAYS.map(([d, label]) => (
            <div key={d} className="flex items-center gap-2 text-sm">
              <span className="w-24 font-semibold">{label}</span>
              <input type="time" className="input w-auto py-1.5" disabled={form.openingHours[d].closed} value={form.openingHours[d].open} onChange={(e) => setDay(d, { open: e.target.value })} aria-label={`${label} open`} />
              <span>–</span>
              <input type="time" className="input w-auto py-1.5" disabled={form.openingHours[d].closed} value={form.openingHours[d].close} onChange={(e) => setDay(d, { close: e.target.value })} aria-label={`${label} close`} />
              <label className="ml-2 flex items-center gap-1"><input type="checkbox" className="accent-brand-600" checked={form.openingHours[d].closed} onChange={(e) => setDay(d, { closed: e.target.checked })} /> Closed</label>
            </div>
          ))}
        </Section>

        <Section title="Loyalty points" hint="Customers earn points when they pay. Staff can use them on a bill after checking the customer.">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={form.loyaltyEnabled} onChange={set('loyaltyEnabled')} /> Loyalty points on</label>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="pp">Points per {c} 100</label><input id="pp" className="input" type="number" min="0" max="100" value={form.pointsPer100} onChange={set('pointsPer100')} /></div>
            <div><label className="label" htmlFor="mr">Min. points to use</label><input id="mr" className="input" type="number" min="1" value={form.minRedeem} onChange={set('minRedeem')} /></div>
          </div>
          <p className="text-xs text-stone-500">1 point = {c} 1. With {form.pointsPer100} points per {c} 100, customers get {form.pointsPer100}% back.</p>
        </Section>

        <Section title="Reviews" hint="Guests who give 4–5 stars see a button to review you on Google. Unhappy guests go to you privately first.">
          <div><label className="label" htmlFor="gr">Google review link</label><input id="gr" className="input" type="url" placeholder="https://g.page/r/..." value={form.googleReviewUrl} onChange={set('googleReviewUrl')} /></div>
        </Section>

        <section className="card space-y-4 p-6 lg:col-span-2">
          <div><h2 className="text-lg font-bold">Delivery areas</h2><p className="text-sm text-stone-500">Each area can have its own fee and minimum order. Changes here save immediately.</p></div>
          <Areas currency={c} />
        </section>

        <section className="card space-y-4 p-6 lg:col-span-2">
          <h2 className="text-lg font-bold">Online payments</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {['JAZZCASH', 'EASYPAISA'].map((p) => (
              <div key={p} className="flex items-center justify-between rounded-xl bg-stone-50 px-4 py-3">
                <span className="font-semibold">{p === 'JAZZCASH' ? 'JazzCash (wallet + cards)' : 'Easypaisa'}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${modes[p] === 'LIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{modes[p] === 'LIVE' ? 'Live' : 'Demo mode'}</span>
              </div>
            ))}
          </div>
          <p className="text-sm text-stone-600">Demo mode uses a built-in test checkout. To take real payments, add your merchant keys to the server’s <code className="rounded bg-stone-100 px-1">.env</code> and restart (see README).</p>
        </section>
      </div>
    </form>
  );
}
