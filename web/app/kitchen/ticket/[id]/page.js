'use client';
// Kitchen order ticket (KOT) for 80 mm thermal printers. Big text, no prices.
// ?print=1 prints automatically (used by the kitchen screen's auto-print).
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { TYPE } from '@/lib/format';

export default function Ticket() {
  const user = useRequireAuth(['ADMIN', 'KITCHEN', 'WAITER']);
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { if (user) api(`/orders/${id}`).then(setOrder).catch((e) => setError(e.message)); }, [user, id]);
  useEffect(() => {
    if (!order || new URLSearchParams(window.location.search).get('print') !== '1') return;
    const t = setTimeout(() => {
      window.print();
      if (window.opener) setTimeout(() => window.close(), 300);
    }, 300);
    return () => clearTimeout(t);
  }, [order]);

  if (error) return <p className="p-4">{error}</p>;
  if (!order) return null;
  const d = new Date(order.createdAt);
  return (
    <main className="ticket mx-auto w-[76mm] bg-white p-2 font-mono text-black">
      <style>{'@page { size: 80mm auto; margin: 2mm; } body { background: white; }'}</style>
      <div className="text-center">
        <p className="text-sm font-bold">KITCHEN ORDER</p>
        <p className="text-3xl font-black">{order.type === 'DINE_IN' ? `TABLE ${order.table?.number}` : TYPE[order.type].label.toUpperCase()}</p>
        {order.type !== 'DINE_IN' && <p className="text-lg font-bold">{order.customerName}</p>}
        <p className="text-sm">#{order.id} · {d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}{order.editedAt ? ' · EDITED' : ''}</p>
      </div>
      <div className="my-2 border-t-2 border-dashed border-black" />
      {order.items.map((i) => (
        <div key={i.id} className="mb-1.5">
          <p className="text-lg font-bold leading-tight">{i.qty} x {i.name}</p>
          {i.options?.map((o) => <p key={o.id} className="pl-5 text-base">+ {o.name}</p>)}
          {i.note && <p className="pl-5 text-base font-bold">** {i.note}</p>}
        </div>
      ))}
      {order.note && (<><div className="my-2 border-t-2 border-dashed border-black" /><p className="text-base font-bold">NOTE: {order.note}</p></>)}
      <div className="my-2 border-t-2 border-dashed border-black" />
      <p className="no-print mt-4 text-center text-xs text-stone-500">Tip: in Chrome, start with --kiosk-printing to print without the dialog.</p>
      <button className="no-print btn-dark mt-2 w-full" onClick={() => window.print()}>Print</button>
    </main>
  );
}
