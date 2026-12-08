'use client';
// Audit log: who did what and when (discounts, cancellations, refunds, price changes, logins…)
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { clock } from '@/lib/format';

const LABEL = {
  LOGIN: 'Logged in', LOGIN_FAILED: 'Failed login', ORDER_CREATE: 'Took order', ORDER_CANCEL: 'Cancelled order', ORDER_EDIT: 'Edited order',
  DISCOUNT: 'Gave discount', PAYMENT: 'Took payment', REFUND: 'Refund', POINTS_REDEEM: 'Used points', POINTS_ADJUST: 'Changed points',
  PRICE_CHANGE: 'Changed price', OPTIONS_CHANGE: 'Changed sizes/add-ons', SETTINGS_CHANGE: 'Changed settings', STAFF_ADD: 'Added staff',
  STAFF_REMOVE: 'Removed staff', PAY_IN: 'Cash added', PAY_OUT: 'Cash taken out', DAY_CLOSE: 'Closed the day', LOW_RATING: 'Low rating',
  PROMO_CREATE: 'Created promo', PROMO_DELETE: 'Deleted promo', STOCK_PURCHASE: 'Stock in', STOCK_WASTE: 'Recorded waste', STOCK_ADJUST: 'Counted stock',
};
const RISKY = new Set(['ORDER_CANCEL', 'DISCOUNT', 'REFUND', 'PRICE_CHANGE', 'PAY_OUT', 'LOGIN_FAILED', 'POINTS_ADJUST', 'STOCK_WASTE', 'STOCK_ADJUST', 'LOW_RATING']);

export default function Audit() {
  useRequireAuth(['ADMIN']);
  const [list, setList] = useState([]);
  const [action, setAction] = useState('');
  const [days, setDays] = useState('7');
  useEffect(() => {
    const q = new URLSearchParams({ ...(action && { action }), days }).toString();
    api(`/admin/audit?${q}`).then(setList).catch(() => {});
  }, [action, days]);
  const describe = (l) => {
    const d = l.details || {};
    if (l.action === 'PRICE_CHANGE') return `${d.name}: Rs ${d.from} → Rs ${d.to}`;
    if (l.action === 'DISCOUNT') return `${d.percent != null ? `${d.percent}%` : `Rs ${d.amount}`} on order #${l.entityId}`;
    if (l.action === 'REFUND') return `Rs ${d.amount} (${d.method}) on #${l.entityId}: ${d.reason}`;
    if (l.action === 'ORDER_CANCEL') return `Order #${l.entityId} (Rs ${d.total}, was ${String(d.status || '').toLowerCase()})`;
    if (l.action === 'DAY_CLOSE') return `Expected Rs ${d.expected}, counted Rs ${d.counted}, difference Rs ${d.difference}`;
    if (l.action === 'PAY_OUT' || l.action === 'PAY_IN') return `Rs ${d.amount}: ${d.reason}`;
    if (l.action === 'LOW_RATING') return `${d.rating}★ on #${l.entityId}${d.comment ? `: “${d.comment}”` : ''}`;
    if (l.action.startsWith('STOCK_')) return `${d.name}: ${d.qty} (${d.note || 'no note'})`;
    if (l.entity === 'order' && l.entityId) return `Order #${l.entityId}${d.method ? ` · ${d.method}` : ''}${d.points ? ` · ${d.points} pts` : ''}`;
    return d.email || d.reason || d.code || (d.fields ? d.fields.join(', ') : '');
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Audit log</h1><p className="text-sm text-stone-500">Every sensitive action with who did it. Red rows are worth a look.</p></div>
        <div className="flex gap-2">
          <select className="input w-auto" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action"><option value="">All actions</option>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className="input w-auto" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period"><option value="1">Today</option><option value="7">7 days</option><option value="30">30 days</option><option value="365">1 year</option></select>
        </div>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500"><tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">What</th><th className="px-4 py-3">Details</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {list.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-stone-500">Nothing logged in this period.</td></tr>}
            {list.map((l) => (
              <tr key={l.id} className={RISKY.has(l.action) ? 'bg-red-50/40' : ''}>
                <td className="whitespace-nowrap px-4 py-2.5 text-stone-500">{new Date(l.createdAt).toLocaleDateString('en-GB')} {clock(l.createdAt)}</td>
                <td className="px-4 py-2.5 font-semibold">{l.userName || 'System'}</td>
                <td className={`px-4 py-2.5 ${RISKY.has(l.action) ? 'font-semibold text-red-700' : ''}`}>{LABEL[l.action] || l.action}</td>
                <td className="px-4 py-2.5 text-stone-600">{describe(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
