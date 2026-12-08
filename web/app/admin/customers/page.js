'use client';
// Customers: who comes back, how much they spend, points, and WhatsApp offers
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { download } from '@/lib/download';
import { money, clock, statusLabel } from '@/lib/format';
import { waLink } from '@/lib/whatsapp';
import { useAdmin } from '@/lib/admin-context';

const SEGMENTS = [['', 'All'], ['regular', 'Regulars (3+ orders)'], ['vip', 'Big spenders'], ['new', 'New'], ['inactive', 'Not seen in 30 days']];

export default function Customers() {
  const { user, settings } = useAdmin();
  const isAdmin = user?.role === 'ADMIN';
  const c = settings?.currency || 'Rs';
  const [data, setData] = useState(null);
  const [segment, setSegment] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const [offer, setOffer] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const q = new URLSearchParams({ segment, search }).toString();
    api(`/admin/customers?${q}`).then(setData).catch((e) => setError(e.message));
  }, [segment, search]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    setOffer(`Assalam o Alaikum! 👋 We miss you at ${settings?.name || 'our restaurant'}. Show this message for 10% off your next order this week. Order online: ${typeof window !== 'undefined' ? window.location.origin : ''}/order`);
  }, [settings]);

  async function openCustomer(id) { setOpen(await api(`/admin/customers/${id}`)); }
  async function adjust(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api(`/admin/customers/${open.id}/points`, { method: 'POST', body: { change: Number(f.get('change')), reason: f.get('reason') } });
      await openCustomer(open.id);
      load();
      e.target.reset();
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Customers</h1>
          <p className="text-sm text-stone-500">Everyone who ordered with a phone number. Bring them back with points and WhatsApp offers.</p>
        </div>
        {isAdmin && <button className="btn-ghost" onClick={() => download(`/admin/customers.csv?segment=${segment}`, 'customers.csv').catch((e) => setError(e.message))}>⬇ Export (Excel)</button>}
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Customers</p><p className="text-2xl font-extrabold">{data.stats.total}</p></div>
          <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Came back</p><p className="text-2xl font-extrabold">{data.stats.total ? Math.round((data.stats.repeat / data.stats.total) * 100) : 0}%</p></div>
          <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Points they hold</p><p className="text-2xl font-extrabold">{data.stats.points.toLocaleString()}</p></div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search name or phone…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search customers" />
        {SEGMENTS.map(([k, l]) => <button key={k} onClick={() => setSegment(k)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${segment === k ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>{l}</button>)}
      </div>
      <details className="card p-4">
        <summary className="cursor-pointer font-bold">WhatsApp offer message</summary>
        <textarea className="input mt-3" rows={3} value={offer} onChange={(e) => setOffer(e.target.value)} aria-label="Offer message" />
        <p className="mt-1 text-xs text-stone-500">Click “Send offer” next to a customer to open WhatsApp with this message. Only message customers who agreed to hear from you.</p>
      </details>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Orders</th><th className="px-4 py-3">Spent</th><th className="px-4 py-3">Points</th><th className="px-4 py-3">Last order</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data?.customers.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-stone-500">No customers here.</td></tr>}
            {data?.customers.map((x) => (
              <tr key={x.id} className="hover:bg-stone-50">
                <td className="px-4 py-3"><button className="text-left" onClick={() => openCustomer(x.id)}><b>{x.name || 'Unknown'}</b><br /><span className="text-xs text-stone-500">{x.phone}</span></button></td>
                <td className="px-4 py-3">{x.totalOrders}</td>
                <td className="px-4 py-3">{money(x.totalSpent, c)}</td>
                <td className="px-4 py-3 font-semibold text-emerald-700">{x.points}</td>
                <td className="px-4 py-3 text-stone-500">{x.lastOrderAt ? new Date(x.lastOrderAt).toLocaleDateString('en-GB') : '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <a className="btn-ghost px-3 py-1.5 text-xs" href={waLink(x.phone, offer)} target="_blank" rel="noopener noreferrer">Send offer</a>
                  <button className="btn-ghost ml-1.5 px-3 py-1.5 text-xs" onClick={() => openCustomer(x.id)}>Details</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => setOpen(null)}>
          <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div><h2 className="text-xl font-extrabold">{open.name || 'Customer'}</h2><p className="text-sm text-stone-500">{open.phone} · since {new Date(open.createdAt).toLocaleDateString('en-GB')}</p></div>
              <button onClick={() => setOpen(null)} className="btn-ghost px-3 py-1.5">Close</button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Orders</p><p className="font-bold">{open.totalOrders}</p></div>
              <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Spent</p><p className="font-bold">{money(open.totalSpent, c)}</p></div>
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Points</p><p className="font-bold text-emerald-800">{open.points}</p></div>
            </div>
            {open.favourites.length > 0 && <p className="mt-4 text-sm"><b>Usually orders:</b> {open.favourites.map((f) => `${f.name} (${f.qty})`).join(', ')}</p>}
            <a className="btn-primary mt-4 w-full" href={waLink(open.phone, offer)} target="_blank" rel="noopener noreferrer">WhatsApp offer</a>
            {isAdmin && (
              <form onSubmit={adjust} className="mt-4 flex gap-2">
                <input name="change" type="number" required className="input w-24" placeholder="± pts" aria-label="Points change" />
                <input name="reason" required minLength={3} className="input" placeholder="Reason (e.g. sorry for the delay)" aria-label="Reason" />
                <button className="btn-dark">Save</button>
              </form>
            )}
            <h3 className="mt-6 font-bold">Order history</h3>
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {open.orders.map((o) => (
                <li key={o.id} className="py-2">
                  <div className="flex justify-between"><span>#{o.id} · {new Date(o.createdAt).toLocaleDateString('en-GB')} {clock(o.createdAt)}</span><b>{money(o.total, c)}</b></div>
                  <p className="text-xs text-stone-500">{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · {statusLabel(o)}{o.rating ? ` · ${'★'.repeat(o.rating)}` : ''}</p>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
