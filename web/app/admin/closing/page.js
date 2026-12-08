'use client';
// Day closing: how much cash should be in the drawer vs how much is there
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { money, PAY_METHOD, clock } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';

export default function Closing() {
  useRequireAuth(['ADMIN']);
  const { settings } = useAdmin();
  const c = settings?.currency || 'Rs';
  const [cur, setCur] = useState(null);
  const [history, setHistory] = useState([]);
  const [move, setMove] = useState({ type: 'PAY_OUT', amount: '', reason: '' });
  const [close, setClose] = useState({ countedCash: '', cashLeft: '', note: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const load = useCallback(() => {
    api('/closing/current').then(setCur).catch((e) => setError(e.message));
    api('/closing/history').then(setHistory).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  async function addMove(e) {
    e.preventDefault();
    setError('');
    try { await api('/closing/movements', { method: 'POST', body: { ...move, amount: Number(move.amount) } }); setMove({ type: move.type, amount: '', reason: '' }); load(); } catch (err) { setError(err.message); }
  }
  async function doClose(e) {
    e.preventDefault();
    setError('');
    if (cur.openOrders > 0 && !window.confirm(`${cur.openOrders} orders (${money(cur.openOrdersValue, c)}) are still unpaid. Close the day anyway?`)) return;
    try {
      const row = await api('/closing/close', { method: 'POST', body: { countedCash: Number(close.countedCash), cashLeft: Number(close.cashLeft) || 0, note: close.note } });
      setDone(row);
      setClose({ countedCash: '', cashLeft: '', note: '' });
      load();
    } catch (err) { setError(err.message); }
  }

  if (!cur) return <p className="text-stone-500">{error || 'Loading…'}</p>;
  const diff = close.countedCash === '' ? null : Number(close.countedCash) - cur.expectedCash;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold">Day closing</h1>
        <p className="text-sm text-stone-500">Shift started {new Date(cur.openedAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}. Count the cash in the drawer and close the day.</p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {done && (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>✅ Day closed. Difference: <b>{done.difference === 0 ? 'none, cash is exact' : money(done.difference, c)}</b></span>
          <Link href={`/admin/closing/${done.id}`} className="font-semibold underline">Print Z report</Link>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="font-bold">Cash drawer</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt>Opening cash (left from last closing)</dt><dd>{money(cur.openingCash, c)}</dd></div>
            <div className="flex justify-between"><dt>+ Cash sales</dt><dd>{money(cur.cashSales, c)}</dd></div>
            <div className="flex justify-between"><dt>− Cash refunds</dt><dd>{money(cur.refundsByMethod.CASH || 0, c)}</dd></div>
            <div className="flex justify-between"><dt>+ Cash added (pay-in)</dt><dd>{money(cur.payIns, c)}</dd></div>
            <div className="flex justify-between"><dt>− Cash taken out (pay-out)</dt><dd>{money(cur.payOuts, c)}</dd></div>
            <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-extrabold"><dt>Should be in the drawer</dt><dd>{money(cur.expectedCash, c)}</dd></div>
          </dl>
          <h3 className="mt-5 font-bold">Other payments this shift</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {Object.entries(cur.byMethod).filter(([k]) => k !== 'CASH').map(([k, v]) => <div key={k} className="rounded-lg bg-stone-50 p-2"><p className="text-xs text-stone-500">{PAY_METHOD[k] || k}</p><p className="font-bold">{money(v, c)}</p></div>)}
            <div className="rounded-lg bg-stone-50 p-2"><p className="text-xs text-stone-500">Orders</p><p className="font-bold">{cur.orders} · {money(cur.sales, c)}</p></div>
            <div className="rounded-lg bg-stone-50 p-2"><p className="text-xs text-stone-500">Discounts</p><p className="font-bold">{money(cur.discounts, c)}</p></div>
            <div className="rounded-lg bg-stone-50 p-2"><p className="text-xs text-stone-500">Cancelled</p><p className="font-bold">{cur.cancelled}</p></div>
          </div>
          {cur.openOrders > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">⚠️ {cur.openOrders} {cur.openOrders === 1 ? 'order' : 'orders'} ({money(cur.openOrdersValue, c)}) still unpaid.</p>}
        </div>

        <div className="space-y-4">
          <form onSubmit={addMove} className="card space-y-3 p-5">
            <h2 className="font-bold">Cash in / out</h2>
            <div className="flex rounded-xl bg-stone-100 p-1">
              {[['PAY_OUT', 'Take out'], ['PAY_IN', 'Add']].map(([k, l]) => <button type="button" key={k} onClick={() => setMove({ ...move, type: k })} className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${move.type === k ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{l}</button>)}
            </div>
            <input className="input" type="number" min="1" required placeholder="Amount" value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value })} aria-label="Amount" />
            <input className="input" required minLength={2} placeholder={move.type === 'PAY_OUT' ? 'e.g. Bought ice, rider petrol' : 'e.g. Change from bank'} value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} aria-label="Reason" />
            <button className="btn-dark w-full">Save</button>
            {cur.movements.length > 0 && (
              <ul className="space-y-1 text-xs text-stone-600">
                {cur.movements.map((m) => <li key={m.id} className="flex justify-between"><span>{clock(m.createdAt)} {m.reason}</span><span className={m.type === 'PAY_OUT' ? 'text-red-700' : 'text-emerald-700'}>{m.type === 'PAY_OUT' ? '−' : '+'}{money(m.amount, c)}</span></li>)}
              </ul>
            )}
          </form>

          <form onSubmit={doClose} className="card space-y-3 p-5">
            <h2 className="font-bold">Close the day</h2>
            <div><label className="label" htmlFor="cc">Cash counted in drawer</label><input id="cc" className="input" type="number" min="0" required value={close.countedCash} onChange={(e) => setClose({ ...close, countedCash: e.target.value })} /></div>
            {diff !== null && <p className={`text-sm font-bold ${diff === 0 ? 'text-emerald-700' : 'text-red-700'}`}>{diff === 0 ? '✓ Cash is exact' : diff > 0 ? `${money(diff, c)} extra` : `${money(-diff, c)} short`}</p>}
            <div><label className="label" htmlFor="cl">Cash left for tomorrow (float)</label><input id="cl" className="input" type="number" min="0" value={close.cashLeft} onChange={(e) => setClose({ ...close, cashLeft: e.target.value })} placeholder="0" /></div>
            <input className="input" placeholder="Note (optional)" value={close.note} onChange={(e) => setClose({ ...close, note: e.target.value })} aria-label="Note" />
            <button className="btn-primary w-full">Close day</button>
          </form>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="border-b border-stone-100 px-4 py-3 font-bold">Past closings</h2>
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="px-4 py-2">Closed</th><th className="px-4 py-2">Expected</th><th className="px-4 py-2">Counted</th><th className="px-4 py-2">Difference</th><th className="px-4 py-2">By</th><th className="px-4 py-2" /></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {history.map((h) => (
              <tr key={h.id}>
                <td className="px-4 py-2">{new Date(h.closedAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td className="px-4 py-2">{money(h.expectedCash, c)}</td>
                <td className="px-4 py-2">{money(h.countedCash, c)}</td>
                <td className={`px-4 py-2 font-bold ${h.difference === 0 ? 'text-emerald-700' : 'text-red-700'}`}>{h.difference === 0 ? 'Exact' : money(h.difference, c)}</td>
                <td className="px-4 py-2">{h.userName}</td>
                <td className="px-4 py-2 text-right"><Link href={`/admin/closing/${h.id}`} className="font-semibold text-brand-600">Z report</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
