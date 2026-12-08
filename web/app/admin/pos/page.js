'use client';
// POS: staff takes an order for a walk-in, a phone order, or a guest without a smartphone
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { money, TYPE } from '@/lib/format';
import { useAdmin } from '@/lib/admin-context';
import ItemPicker, { linesToPayload } from '@/components/staff/ItemPicker';

const emptyCustomer = { customerName: '', customerPhone: '', address: '', deliveryAreaId: '' };

export default function POS() {
  const { settings } = useAdmin();
  const currency = settings?.currency || 'Rs';
  const [menu, setMenu] = useState([]);
  const [tables, setTables] = useState([]);
  const [type, setType] = useState('DINE_IN');
  const [tableId, setTableId] = useState('');
  const [customer, setCustomer] = useState(emptyCustomer);
  const [lines, setLines] = useState({});
  const [promoCode, setPromoCode] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [areas, setAreas] = useState([]);
  const [known, setKnown] = useState(null);

  const loadMenu = () => api('/menu/categories').then(setMenu).catch((e) => setError(e.message));
  useEffect(() => {
    loadMenu();
    api('/tables').then(setTables).catch(() => {});
    api('/menu/areas').then((a) => setAreas(a.filter((x) => x.active))).catch(() => {});
  }, []);

  async function place() {
    setError('');
    setBusy(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: {
          type, tableId: type === 'DINE_IN' ? Number(tableId) || undefined : undefined, ...customer,
          deliveryAreaId: customer.deliveryAreaId ? Number(customer.deliveryAreaId) : undefined,
          note, promoCode: promoCode || undefined, items: linesToPayload(lines),
        },
      });
      setDone(order);
      setLines({});
      setCustomer(emptyCustomer);
      setKnown(null);
      setPromoCode('');
      setNote('');
      loadMenu();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  const count = Object.values(lines).reduce((s, l) => s + l.qty, 0);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">New order</h1>
          <p className="text-sm text-stone-500">For walk-ins, phone orders and guests without a phone.</p>
        </div>
        <div className="flex rounded-xl bg-stone-100 p-1">
          {Object.entries(TYPE).map(([k, v]) => (
            <button key={k} onClick={() => setType(k)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${type === k ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{v.icon} {v.label}</button>
          ))}
        </div>
      </div>

      {done && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>✅ Order #{done.id} sent to the kitchen · {money(done.total, currency)}{done.discount > 0 && ` (discount ${money(done.discount, currency)})`}</span>
          <span className="flex gap-3">
            <Link href={`/admin/orders/${done.id}/bill`} className="font-semibold underline">Print bill</Link>
            <button onClick={() => setDone(null)} className="font-semibold">Close</button>
          </span>
        </div>
      )}

      <div className="card mt-4 grid gap-3 p-4 md:grid-cols-4">
        {type === 'DINE_IN' ? (
          <div>
            <label className="label" htmlFor="tb">Table</label>
            <select id="tb" className="input" value={tableId} onChange={(e) => setTableId(e.target.value)}>
              <option value="">Choose table…</option>
              {tables.map((t) => <option key={t.id} value={t.id}>Table {t.number}{t.orders.length ? ' (busy)' : ''}</option>)}
            </select>
          </div>
        ) : (
          <>
            <div><label className="label" htmlFor="pn">Customer name</label><input id="pn" className="input" value={customer.customerName} onChange={(e) => setCustomer({ ...customer, customerName: e.target.value })} /></div>
            <div>
              <label className="label" htmlFor="pp">Phone</label>
              <input id="pp" className="input" inputMode="tel" value={customer.customerPhone}
                onChange={(e) => setCustomer({ ...customer, customerPhone: e.target.value })}
                onBlur={async () => {
                  const digits = customer.customerPhone.replace(/[^0-9]/g, '');
                  if (digits.length < 10) return setKnown(null);
                  try {
                    const c = await api(`/admin/customers/by-phone/${digits}`);
                    setKnown(c);
                    setCustomer((cur) => ({ ...cur, customerName: cur.customerName || c.name }));
                  } catch { setKnown(null); }
                }} />
              {known && <p className="mt-1 text-xs font-semibold text-emerald-700">Returning customer · {known.totalOrders} orders · {known.points} points</p>}
            </div>
          </>
        )}
        {type === 'DELIVERY' && areas.length > 0 && (
          <div>
            <label className="label" htmlFor="ar">Area</label>
            <select id="ar" className="input" value={customer.deliveryAreaId} onChange={(e) => setCustomer({ ...customer, deliveryAreaId: e.target.value })}>
              <option value="">Choose…</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name} ({money(a.fee, currency)})</option>)}
            </select>
          </div>
        )}
        {type === 'DELIVERY' && (
          <div className="md:col-span-2"><label className="label" htmlFor="pa">Address</label><input id="pa" className="input" value={customer.address} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} /></div>
        )}
        <div><label className="label" htmlFor="pc">Promo code</label><input id="pc" className="input uppercase" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} /></div>
        <div className={type === 'DELIVERY' ? '' : 'md:col-span-2'}><label className="label" htmlFor="nt">Note</label><input id="nt" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>

      <div className="mt-4">
        <ItemPicker menu={menu} lines={lines} setLines={setLines} currency={currency} />
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="sticky bottom-4 mt-4 flex justify-end">
        <button onClick={place} disabled={busy || count === 0 || (type === 'DINE_IN' && !tableId)} className="btn-primary px-8 py-3 text-base shadow-lg">
          {busy ? 'Sending…' : `Send to kitchen (${count} items)`}
        </button>
      </div>
      {type === 'DELIVERY' && settings && <p className="mt-2 text-right text-xs text-stone-500">Delivery fee and tax are added automatically. Points can be used from Orders after the order is placed.</p>}
    </div>
  );
}
