'use client';
// Printable Z report (end of day summary)
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { money, PAY_METHOD } from '@/lib/format';
import { useAdmin } from '@/lib/admin-context';

export default function ZReport() {
  const { id } = useParams();
  const { settings } = useAdmin();
  const c = settings?.currency || 'Rs';
  const [z, setZ] = useState(null);
  useEffect(() => { api(`/closing/${id}`).then(setZ).catch(() => {}); }, [id]);
  if (!z) return <p className="text-stone-500">Loading…</p>;
  const s = z.summary || {};
  const row = (l, v) => <div className="flex justify-between"><span>{l}</span><span>{v}</span></div>;
  return (
    <div>
      <div className="no-print mb-4 flex gap-2"><Link href="/admin/closing" className="btn-ghost">← Day closing</Link><button onClick={() => window.print()} className="btn-primary">Print</button></div>
      <div className="mx-auto max-w-[320px] bg-white p-6 font-mono text-sm shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <p className="text-center text-lg font-bold">{settings?.name}</p>
        <p className="text-center font-bold">Z REPORT #{z.id}</p>
        <p className="text-center text-xs">{new Date(z.openedAt).toLocaleString('en-PK')} →<br />{new Date(z.closedAt).toLocaleString('en-PK')}</p>
        <div className="my-3 border-t border-dashed border-stone-400" />
        {row('Orders', s.orders ?? '-')}
        {s.sales != null && row('Sales', money(s.sales, c))}
        {s.discounts != null && row('Discounts', money(s.discounts, c))}
        {s.refunds != null && row('Refunds', money(s.refunds, c))}
        {s.cancelled != null && row('Cancelled orders', s.cancelled)}
        {s.byMethod && (<><div className="my-3 border-t border-dashed border-stone-400" />{Object.entries(s.byMethod).map(([k, v]) => <div key={k}>{row(PAY_METHOD[k] || k, money(v, c))}</div>)}</>)}
        <div className="my-3 border-t border-dashed border-stone-400" />
        {row('Opening cash', money(z.openingCash, c))}
        {s.cashSales != null && row('Cash sales', money(s.cashSales, c))}
        {s.payIns != null && row('Pay-ins', money(s.payIns, c))}
        {s.payOuts != null && row('Pay-outs', money(s.payOuts, c))}
        {row('Expected cash', money(z.expectedCash, c))}
        {row('Counted cash', money(z.countedCash, c))}
        <div className="flex justify-between font-bold"><span>DIFFERENCE</span><span>{z.difference === 0 ? '0' : money(z.difference, c)}</span></div>
        {row('Left in drawer', money(z.cashLeft, c))}
        {z.note && <p className="mt-2 text-xs">Note: {z.note}</p>}
        <div className="my-3 border-t border-dashed border-stone-400" />
        <p className="text-center text-xs">Closed by {z.userName}</p>
      </div>
    </div>
  );
}
