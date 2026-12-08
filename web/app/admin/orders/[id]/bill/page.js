'use client';
// Printable receipt (works with normal printers and 80mm thermal printers)
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { money, TYPE, PAY_METHOD, optionText } from '@/lib/format';
import { QRCodeSVG } from 'qrcode.react';
import { useAdmin } from '@/lib/admin-context';

export default function Bill() {
  const { id } = useParams();
  const { settings } = useAdmin();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const currency = settings?.currency || 'Rs';

  useEffect(() => { api(`/orders/${id}`).then(setOrder).catch((e) => setError(e.message)); }, [id]);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!order) return <p className="text-stone-500">Loading…</p>;

  return (
    <div>
      <div className="no-print mb-4 flex gap-2">
        <Link href="/admin/orders" className="btn-ghost">← Orders</Link>
        <button onClick={() => window.print()} className="btn-primary">Print bill</button>
      </div>
      <div className="mx-auto max-w-[320px] bg-white p-6 font-mono text-sm shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <div className="text-center">
          <p className="text-lg font-bold">{settings?.name}</p>
          {settings?.address && <p className="text-xs">{settings.address}</p>}
          {settings?.phone && <p className="text-xs">{settings.phone}</p>}
          {(settings?.ntn || settings?.strn) && <p className="text-xs">{settings.ntn && `NTN ${settings.ntn}`}{settings.ntn && settings.strn && ' · '}{settings.strn && `STRN ${settings.strn}`}</p>}
          <p className="mt-1 text-xs font-bold">{settings?.taxAuthority && (settings?.ntn || settings?.strn) ? 'SALES TAX INVOICE' : 'INVOICE'} INV-{new Date(order.createdAt).toLocaleDateString('en-CA').replaceAll('-', '')}-{order.id}</p>
          <p className="text-xs">{order.type === 'DINE_IN' ? `Table ${order.table?.number}` : TYPE[order.type].label} · Order #{order.id}</p>
          {order.type !== 'DINE_IN' && <p className="text-xs">{order.customerName} · {order.customerPhone}</p>}
          {order.type === 'DELIVERY' && <p className="text-xs">{order.address}</p>}
          <p className="text-xs">{new Date(order.createdAt).toLocaleString('en-PK')}</p>
        </div>
        <div className="my-3 border-t border-dashed border-stone-400" />
        {order.items.map((i) => (
          <div key={i.id} className="flex justify-between gap-2">
            <span>{i.qty} x {i.name}{i.options?.length > 0 && <span className="block pl-3 text-xs">({optionText(i.options)})</span>}</span>
            <span className="whitespace-nowrap">{(i.qty * i.price).toLocaleString()}</span>
          </div>
        ))}
        <div className="my-3 border-t border-dashed border-stone-400" />
        <div className="flex justify-between"><span>Subtotal</span><span>{money(order.subtotal, currency)}</span></div>
        {order.discount > 0 && <div className="flex justify-between"><span>Discount{order.promoCode && order.promoCode !== 'MANUAL' ? ` ${order.promoCode}` : ''}</span><span>-{money(order.discount, currency)}</span></div>}
        {order.pointsUsed > 0 && <div className="flex justify-between"><span>Points</span><span>-{money(order.pointsUsed, currency)}</span></div>}
        {order.tax > 0 && <div className="flex justify-between"><span>{settings?.taxAuthority ? `${settings.taxAuthority} sales tax` : 'Tax'} ({settings?.taxPercent}%)</span><span>{money(order.tax, currency)}</span></div>}
        {order.deliveryFee > 0 && <div className="flex justify-between"><span>Delivery</span><span>{money(order.deliveryFee, currency)}</span></div>}
        <div className="mt-1 flex justify-between text-base font-bold"><span>TOTAL</span><span>{money(order.total, currency)}</span></div>
        <div className="my-3 border-t border-dashed border-stone-400" />
        <p className="text-center font-bold">{order.paymentStatus === 'PAID' ? `PAID (${PAY_METHOD[order.paymentMethod] || order.paymentMethod})` : order.type === 'DELIVERY' ? 'CASH ON DELIVERY' : 'UNPAID'}</p>
        {order.refunded > 0 && <p className="text-center text-xs">Refunded: {money(order.refunded, currency)}</p>}
        {order.customer && <p className="mt-1 text-center text-xs">{order.customer.name || order.customer.phone}{order.pointsEarned ? ` · +${order.pointsEarned} points` : ''} · balance {order.customer.points} pts</p>}
        {order.fbrInvoiceNo && (
          <div className="mt-2 flex flex-col items-center">
            <p className="text-xs">FBR Invoice # {order.fbrInvoiceNo}</p>
            <QRCodeSVG value={order.fbrInvoiceNo} size={90} />
          </div>
        )}
        <p className="mt-3 text-center text-xs">{settings?.receiptFooter || 'Thank you! Please visit again.'}</p>
      </div>
    </div>
  );
}
