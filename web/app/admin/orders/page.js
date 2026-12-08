'use client';
// Orders & bills: live list of all orders (dine-in, takeaway, delivery), status, edit, discount, payment, bill
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { money, STATUS, TYPE, PAY_METHOD, clock, timeAgo, nextStatus, nextLabel, statusLabel, optionText } from '@/lib/format';
import { waLink, billText } from '@/lib/whatsapp';
import { useAdmin } from '@/lib/admin-context';
import ItemPicker, { linesToPayload, orderToLines } from '@/components/staff/ItemPicker';

const SCOPES = [{ key: 'active', label: 'Open' }, { key: 'today', label: 'Today' }, { key: 'all', label: 'All' }];
const PAY = ['CASH', 'CARD', 'JAZZCASH', 'EASYPAISA'];

function EditModal({ order, currency, onClose, onSaved }) {
  const [menu, setMenu] = useState([]);
  const [lines, setLines] = useState(orderToLines(order));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/menu/categories').then(setMenu).catch((e) => setError(e.message)); }, []);
  const reserved = {};
  for (const i of order.items) if (i.menuItemId) reserved[i.menuItemId] = (reserved[i.menuItemId] || 0) + i.qty;

  async function save() {
    setBusy(true);
    setError('');
    try { onSaved(await api(`/orders/${order.id}/items`, { method: 'PUT', body: { items: linesToPayload(lines) } })); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className="card mx-auto max-w-5xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Edit order #{order.id}</h2>
          <button onClick={onClose} className="btn-ghost px-3 py-1.5">Close</button>
        </div>
        <p className="mt-1 text-sm text-stone-500">Stock and totals are updated automatically. The kitchen sees the change instantly.</p>
        <div className="mt-4"><ItemPicker menu={menu} lines={lines} setLines={setLines} currency={currency} extraAllowed={reserved} /></div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={save} disabled={busy || !Object.keys(lines).length} className="btn-primary">Save changes</button>
        </div>
      </div>
    </div>
  );
}

function DiscountModal({ order, currency, onClose, onSaved }) {
  const [mode, setMode] = useState('percent');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  async function save(remove = false) {
    setError('');
    try {
      const body = remove ? { amount: 0 } : mode === 'percent' ? { percent: Number(value) } : { amount: Number(value) };
      onSaved(await api(`/orders/${order.id}/discount`, { method: 'PATCH', body }));
    } catch (e) { setError(e.message); }
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form className="card w-full max-w-sm space-y-4 p-6" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <h2 className="text-lg font-bold">Discount on order #{order.id}</h2>
        <p className="text-sm text-stone-500">Subtotal {money(order.subtotal, currency)}{order.discount > 0 && ` · current discount ${money(order.discount, currency)}`}</p>
        <div className="flex rounded-xl bg-stone-100 p-1">
          {['percent', 'amount'].map((m) => <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${mode === m ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{m === 'percent' ? '%' : currency}</button>)}
        </div>
        <input className="input" type="number" min="0" max={mode === 'percent' ? 100 : order.subtotal} required value={value} onChange={(e) => setValue(e.target.value)} aria-label="Discount value" autoFocus />
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-between gap-2">
          {order.discount > 0 ? <button type="button" onClick={() => save(true)} className="btn-danger">Remove</button> : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
            <button className="btn-primary">Apply</button>
          </div>
        </div>
      </form>
    </div>
  );
}

function CustomerModal({ order, settings, onClose, onSaved }) {
  const currency = settings?.currency || 'Rs';
  const [phone, setPhone] = useState(order.customer?.phone || order.customerPhone || '');
  const [name, setName] = useState(order.customerName || '');
  const [points, setPoints] = useState(order.pointsUsed || '');
  const [error, setError] = useState('');
  const c = order.customer;
  async function attach(e) {
    e.preventDefault();
    setError('');
    try { onSaved(await api(`/orders/${order.id}/customer`, { method: 'PATCH', body: { phone, name } }), false); } catch (err) { setError(err.message); }
  }
  async function redeem(e) {
    e.preventDefault();
    setError('');
    try { onSaved(await api(`/orders/${order.id}/redeem`, { method: 'PATCH', body: { points: Number(points) || 0 } }), true); } catch (err) { setError(err.message); }
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="card w-full max-w-sm space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">Customer & points · #{order.id}</h2>
        {!c ? (
          <form onSubmit={attach} className="space-y-3">
            <p className="text-sm text-stone-500">Add the guest’s mobile number so they earn points ({settings?.pointsPer100} per Rs 100) and you can WhatsApp the bill.</p>
            <input className="input" required inputMode="tel" placeholder="03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone" />
            <input className="input" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
            <button className="btn-primary w-full">Add customer</button>
          </form>
        ) : (
          <>
            <div className="rounded-xl bg-stone-50 p-3 text-sm">
              <p className="font-bold">{c.name || 'Customer'} · {c.phone}</p>
              <p className="text-stone-500">{c.totalOrders} past orders · <b className="text-emerald-700">{c.points} points</b> available{order.pointsUsed ? ` (+${order.pointsUsed} on this order)` : ''}</p>
            </div>
            {order.paymentStatus === 'UNPAID' && settings?.loyaltyEnabled && (
              <form onSubmit={redeem} className="space-y-2">
                <label className="label" htmlFor="rp">Use points (1 point = {currency} 1, min {settings.minRedeem})</label>
                <div className="flex gap-2">
                  <input id="rp" className="input" type="number" min="0" value={points} onChange={(e) => setPoints(e.target.value)} />
                  <button className="btn-primary whitespace-nowrap">Apply</button>
                </div>
                <p className="text-xs text-stone-500">Confirm the customer’s identity before using their points. 0 removes points from this order.</p>
              </form>
            )}
          </>
        )}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button onClick={onClose} className="btn-ghost w-full">Close</button>
      </div>
    </div>
  );
}

function RefundModal({ order, currency, onClose, onSaved }) {
  const left = order.total - order.refunded;
  const [amount, setAmount] = useState(String(left));
  const [method, setMethod] = useState(order.paymentMethod || 'CASH');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try { onSaved(await api(`/orders/${order.id}/refund`, { method: 'POST', body: { amount: Number(amount), method, reason } })); } catch (err) { setError(err.message); }
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form onSubmit={save} className="card w-full max-w-sm space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">Refund order #{order.id}</h2>
        <p className="text-sm text-stone-500">Paid {money(order.total, currency)}{order.refunded > 0 && ` · already refunded ${money(order.refunded, currency)}`}</p>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="ra">Amount</label><input id="ra" className="input" type="number" min="1" max={left} required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div>
            <label className="label" htmlFor="rm">Paid back by</label>
            <select id="rm" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{PAY.map((m) => <option key={m} value={m}>{PAY_METHOD[m]}</option>)}</select>
          </div>
        </div>
        <div><label className="label" htmlFor="rr">Reason</label><input id="rr" className="input" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong dish served" /></div>
        <p className="text-xs text-stone-500">Recorded in reports, the day closing and the audit log.</p>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-ghost">Cancel</button><button className="btn-danger">Refund</button></div>
      </form>
    </div>
  );
}

export default function Orders() {
  const { user, settings, subscribe } = useAdmin();
  const isAdmin = user?.role === 'ADMIN';
  const currency = settings?.currency || 'Rs';
  const [scope, setScope] = useState('active');
  const [typeFilter, setTypeFilter] = useState('');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(null);
  const [editing, setEditing] = useState(null);
  const [discounting, setDiscounting] = useState(null);
  const [custFor, setCustFor] = useState(null);
  const [refunding, setRefunding] = useState(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const printTicket = (id) => window.open(`/kitchen/ticket/${id}?print=1`, 'kot', 'width=380,height=600');

  const load = useCallback(() => {
    setLoading(true);
    api(`/orders?scope=${scope}`).then(setOrders).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [scope]);
  useEffect(() => { load(); }, [load]);

  const replace = (order) => setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev.map((o) => (o.id === order.id ? order : o)) : [order, ...prev]));
  useEffect(() => subscribe((event, order) => { if (event.startsWith('order:')) replace(order); }), [subscribe]);

  async function act(path, body) {
    setError('');
    try { replace(await api(path, { method: 'PATCH', body })); } catch (e) { setError(e.message); }
  }

  const visible = orders
    .filter((o) => (scope === 'active' ? o.status !== 'CANCELLED' && !(o.paymentStatus === 'PAID' && o.status === 'SERVED') : true))
    .filter((o) => !typeFilter || o.type === typeFilter);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Orders & bills</h1>
          <p className="text-sm text-stone-500">New orders appear here automatically.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/pos" className="btn-primary">+ New order</Link>
          <select className="input w-auto" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by type">
            <option value="">All types</option>
            {Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <div className="flex rounded-xl bg-stone-100 p-1">
            {SCOPES.map((t) => <button key={t.key} onClick={() => setScope(t.key)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${scope === t.key ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{t.label}</button>)}
          </div>
        </div>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" onClick={() => setError('')}>{error}</p>}

      <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {!loading && visible.length === 0 && <p className="text-stone-500">No orders here.</p>}
        {visible.map((o) => {
          const canEdit = ['AWAITING_PAYMENT', 'PENDING', 'PREPARING'].includes(o.status) && o.paymentStatus === 'UNPAID';
          const n = nextStatus(o);
          return (
            <article key={o.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-extrabold">
                    {o.type === 'DINE_IN' ? `Table ${o.table?.number}` : o.customerName}
                    <span className="ml-1.5 text-sm font-medium text-stone-400">#{o.id}</span>
                  </p>
                  <p className="text-xs text-stone-500">{clock(o.createdAt)} · {timeAgo(o.createdAt)} ago{o.source === 'STAFF' && ' · by staff'}{o.editedAt && ' · edited'}</p>
                  {o.customer && <p className="mt-0.5 text-xs font-semibold text-emerald-700">👤 {o.customer.name || o.customer.phone} · {o.customer.points} pts</p>}
                  {o.rating && <p className="mt-0.5 text-xs font-semibold text-amber-600">{'★'.repeat(o.rating)}{o.feedback && <span className="font-normal text-stone-500"> “{o.feedback}”</span>}</p>}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TYPE[o.type].color}`}>{TYPE[o.type].icon} {TYPE[o.type].label}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS[o.status].color}`}>{statusLabel(o)}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${o.paymentStatus === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
                    {o.paymentStatus === 'PAID' ? `Paid · ${PAY_METHOD[o.paymentMethod] || o.paymentMethod}` : 'Unpaid'}
                  </span>
                </div>
              </div>
              {o.type !== 'DINE_IN' && (
                <div className="mt-2 rounded-lg bg-stone-50 px-3 py-2 text-sm">
                  <a href={`tel:${o.customerPhone}`} className="font-semibold text-brand-700">📞 {o.customerPhone}</a>
                  {o.type === 'DELIVERY' && <p className="mt-0.5 text-stone-600">📍 {o.deliveryArea && <b>{o.deliveryArea}: </b>}{o.address}</p>}
                </div>
              )}
              <ul className="mt-3 flex-1 space-y-1 text-sm">
                {o.items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-2">
                    <span>{i.qty} × {i.name}{i.options?.length > 0 && <span className="text-stone-500"> · {optionText(i.options)}</span>}{i.note && <span className="text-brand-700"> ({i.note})</span>}</span>
                    <span className="text-stone-500">{money(i.qty * i.price, currency)}</span>
                  </li>
                ))}
              </ul>
              {o.note && <p className="mt-2 text-sm text-brand-700">📝 {o.note}</p>}
              <div className="mt-3 space-y-0.5 border-t border-stone-100 pt-3 text-sm">
                {o.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount {o.promoCode === 'MANUAL' ? '' : `(${o.promoCode})`}</span><span>− {money(o.discount, currency)}</span></div>}
                {o.pointsUsed > 0 && <div className="flex justify-between text-emerald-700"><span>Points used</span><span>− {money(o.pointsUsed, currency)}</span></div>}
                {o.deliveryFee > 0 && <div className="flex justify-between text-stone-500"><span>Delivery</span><span>{money(o.deliveryFee, currency)}</span></div>}
                <div className="flex justify-between font-extrabold"><span>Total</span><span>{money(o.total, currency)}</span></div>
                {o.refunded > 0 && <div className="flex justify-between font-semibold text-red-700"><span>Refunded</span><span>− {money(o.refunded, currency)}</span></div>}
              </div>

              {paying === o.id ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {PAY.map((m) => <button key={m} onClick={() => { act(`/orders/${o.id}/pay`, { method: m }); setPaying(null); }} className="btn-primary px-2">{PAY_METHOD[m]}</button>)}
                  <button onClick={() => setPaying(null)} className="col-span-2 text-xs font-semibold text-stone-500">Cancel</button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {n && o.status !== 'AWAITING_PAYMENT' && <button onClick={() => act(`/orders/${o.id}/status`, { status: n })} className="btn-dark flex-1">{nextLabel(o)}</button>}
                  {o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED' && <button onClick={() => setPaying(o.id)} className="btn-primary flex-1">Take payment</button>}
                  {canEdit && <button onClick={() => setEditing(o)} className="btn-ghost">Edit</button>}
                  {isAdmin && o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED' && <button onClick={() => setDiscounting(o)} className="btn-ghost">Discount</button>}
                  <Link href={`/admin/orders/${o.id}/bill`} className="btn-ghost">Bill</Link>
                  <button onClick={() => printTicket(o.id)} className="btn-ghost" title="Kitchen ticket">KOT</button>
                  {o.status !== 'CANCELLED' && <button onClick={() => setCustFor(o)} className="btn-ghost" title="Customer and points">👤</button>}
                  {(o.customer?.phone || o.customerPhone) && (
                    <a href={waLink(o.customer?.phone || o.customerPhone, billText(o, settings, origin))} target="_blank" rel="noopener noreferrer" className="btn-ghost" title="Send bill on WhatsApp">WhatsApp</a>
                  )}
                  {isAdmin && o.paymentStatus === 'PAID' && o.refunded < o.total && <button onClick={() => setRefunding(o)} className="btn-ghost">Refund</button>}
                  {o.paymentStatus === 'UNPAID' && !['CANCELLED', 'SERVED'].includes(o.status) && (
                    <button onClick={() => window.confirm(`Cancel order #${o.id}? Stock will be returned.`) && act(`/orders/${o.id}/status`, { status: 'CANCELLED' })} className="btn-danger">Cancel</button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {editing && <EditModal order={editing} currency={currency} onClose={() => setEditing(null)} onSaved={(o) => { replace(o); setEditing(null); }} />}
      {custFor && <CustomerModal order={custFor} settings={settings} onClose={() => setCustFor(null)} onSaved={(o, close) => { replace(o); if (close) setCustFor(null); else setCustFor(o); }} />}
      {refunding && <RefundModal order={refunding} currency={currency} onClose={() => setRefunding(null)} onSaved={(o) => { replace(o); setRefunding(null); }} />}
      {discounting && <DiscountModal order={discounting} currency={currency} onClose={() => setDiscounting(null)} onSaved={(o) => { replace(o); setDiscounting(null); }} />}
    </div>
  );
}
