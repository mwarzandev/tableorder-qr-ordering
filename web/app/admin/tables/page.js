'use client';
// Tables & QR codes: see which tables are busy, print QR codes for each table
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useAdmin } from '@/lib/admin-context';

export default function Tables() {
  const { user, settings, subscribe } = useAdmin();
  const isAdmin = user?.role === 'ADMIN';
  const currency = settings?.currency || 'Rs';
  const [tables, setTables] = useState([]);
  const [number, setNumber] = useState('');
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState('');
  const [printOne, setPrintOne] = useState(null);

  const load = useCallback(() => api('/tables').then(setTables).catch((e) => setError(e.message)), []);
  useEffect(() => { setOrigin(window.location.origin); load(); }, [load]);
  useEffect(() => subscribe(() => load()), [subscribe, load]);

  const run = async (fn) => {
    setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); }
  };

  function print(table) {
    setPrintOne(table?.id ?? null);
    setTimeout(() => window.print(), 50);
  }

  const urlFor = (t) => `${origin}/t/${t.token}`;

  return (
    <div>
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Tables & QR codes</h1>
          <p className="text-sm text-stone-500">Print a QR for each table. Guests scan it to open the menu for that table.</p>
        </div>
        <div className="flex gap-2">
          {isAdmin && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => api('/tables', { method: 'POST', body: { number: Number(number) } })).then(() => setNumber('')); }}>
              <input className="input w-32" type="number" min="1" placeholder="Table no." value={number} onChange={(e) => setNumber(e.target.value)} required />
              <button className="btn-dark whitespace-nowrap">Add table</button>
            </form>
          )}
          <button className="btn-primary" onClick={() => print(null)}>Print all QR</button>
        </div>
      </div>

      {error && <p className="no-print mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-2">
        {tables.map((t) => {
          const due = t.orders.reduce((s, o) => s + o.total, 0);
          const busy = t.orders.length > 0;
          return (
            <div key={t.id} className={`card break-inside-avoid p-5 text-center ${printOne !== null && printOne !== t.id ? 'print:hidden' : ''}`}>
              <div className="no-print mb-3 flex items-center justify-between text-left">
                <span className="text-lg font-extrabold">Table {t.number}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${busy ? 'bg-brand-100 text-brand-700' : 'bg-emerald-100 text-emerald-700'}`}>
                  {busy ? `Busy · ${money(due, currency)} due` : 'Free'}
                </span>
              </div>
              <p className="hidden text-xl font-extrabold print:block">{settings?.name}</p>
              {origin && <QRCodeSVG value={urlFor(t)} size={180} className="mx-auto" marginSize={2} />}
              <p className="mt-2 hidden text-2xl font-extrabold print:block">Table {t.number}</p>
              <p className="hidden text-sm print:block">Scan to see the menu & order</p>
              <div className="no-print mt-3 flex flex-wrap justify-center gap-2">
                <Link href={`/t/${t.token}`} target="_blank" className="btn-ghost px-3 py-1.5 text-xs">Open menu</Link>
                <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => print(t)}>Print</button>
                {busy && <Link href={`/admin/orders`} className="btn-ghost px-3 py-1.5 text-xs">Orders</Link>}
                {isAdmin && (
                  <>
                    <button className="btn-ghost px-3 py-1.5 text-xs" title="Old printed QR will stop working"
                      onClick={() => window.confirm(`Make a new QR for table ${t.number}? The old printed QR will stop working.`) && run(() => api(`/tables/${t.id}/regenerate`, { method: 'POST' }))}>New QR</button>
                    <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => window.confirm(`Delete table ${t.number}?`) && run(() => api(`/tables/${t.id}`, { method: 'DELETE' }))}>✕</button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
