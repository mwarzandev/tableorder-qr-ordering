'use client';
// Owner dashboard: today's sale at a glance, updates live when orders come in or bills are paid
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { money, STATUS, TYPE, PAY_METHOD, clock, qtyLabel, statusLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';

function Stat({ label, value, hint, accent }) {
  return (
    <div className={`card p-5 ${accent ? 'bg-ink-900 text-white ring-0' : ''}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide ${accent ? 'text-brand-200' : 'text-stone-500'}`}>{label}</p>
      <p className="mt-2 text-3xl font-extrabold">{value}</p>
      {hint && <p className={`mt-1 text-sm ${accent ? 'text-stone-300' : 'text-stone-500'}`}>{hint}</p>}
    </div>
  );
}

function Bars({ data, valueKey, labelKey, currency, highlightLast }) {
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  return (
    <div className="flex h-48 items-end gap-2">
      {data.map((d, i) => (
        <div key={d[labelKey]} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-[10px] font-semibold text-stone-500 opacity-0 transition group-hover:opacity-100">{money(d[valueKey], currency)}</span>
          <div className={`w-full rounded-t-md ${highlightLast && i === data.length - 1 ? 'bg-brand-600' : 'bg-brand-200'}`}
            style={{ height: `${Math.max(2, (d[valueKey] / max) * 100)}%` }} title={`${d[labelKey]}: ${money(d[valueKey], currency)}`} />
          <span className="whitespace-nowrap text-[10px] text-stone-500">{d[labelKey]}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  useRequireAuth(['ADMIN']);
  const { settings, subscribe } = useAdmin();
  const [report, setReport] = useState(null);
  const [recent, setRecent] = useState([]);
  const [insights, setInsights] = useState([]);
  const [error, setError] = useState('');
  const currency = settings?.currency || 'Rs';

  const load = useCallback(() => {
    Promise.all([api('/reports/today'), api('/orders?scope=today')])
      .then(([r, o]) => { setReport(r); setRecent(o.slice(0, 8)); })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => { load(); api('/analytics/insights').then(setInsights).catch(() => {}); }, [load]);
  useEffect(() => subscribe(() => load()), [subscribe, load]); // orders + stock events

  if (error) return <p className="text-red-600">{error}</p>;
  if (!report) return <p className="text-stone-500">Loading dashboard…</p>;
  const { summary, topItems, hourly, byMethod, byType, last7Days, statusCount, lowStock } = report;
  const activeHours = hourly.filter((h) => h.hour >= 11 && h.hour <= 23).map((h) => ({ ...h, label: `${h.hour % 12 || 12}${h.hour < 12 ? 'a' : 'p'}` }));
  const inKitchen = statusCount.PENDING + statusCount.PREPARING;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Today’s sale</h1>
        <p className="text-sm text-stone-500">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · updates live</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat accent label="Total sale" value={money(summary.grossSales, currency)} hint={`${summary.orders} ${summary.orders === 1 ? 'order' : 'orders'}`} />
        <Stat label="Collected" value={money(summary.collected, currency)} hint={`Cash ${money(byMethod.CASH, currency)} · Online ${money(byMethod.JAZZCASH + byMethod.EASYPAISA + byMethod.CARD, currency)}`} />
        <Stat label="Bills pending" value={money(summary.pending, currency)} hint="Not paid yet" />
        <Stat label="Average order" value={money(summary.avgOrder, currency)} hint={`${inKitchen} in kitchen · ${summary.cancelled} cancelled`} />
      </div>

      {insights.length > 0 && (
        <div className="card p-5">
          <h2 className="font-bold">💡 Smart insights</h2>
          <p className="text-xs text-stone-500">Worked out from your own orders, stock and ratings.</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {insights.map((i, k) => (
              <div key={k} className={`rounded-xl p-3 ${i.level === 'warn' ? 'bg-red-50 text-red-900' : i.level === 'good' ? 'bg-emerald-50 text-emerald-900' : 'bg-stone-50'}`}>
                <p className="text-sm font-bold">{i.level === 'warn' ? '⚠️ ' : i.level === 'good' ? '📈 ' : ''}{i.title}</p>
                <p className="mt-0.5 text-xs opacity-80">{i.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {lowStock.length > 0 && (
        <Link href="/admin/inventory" className="block rounded-2xl bg-red-50 p-4 ring-1 ring-red-200">
          <p className="font-bold text-red-800">⚠️ {lowStock.length} ingredient{lowStock.length > 1 ? 's' : ''} running low</p>
          <p className="mt-1 text-sm text-red-700">{lowStock.map((i) => `${i.name} (${qtyLabel(i.stock, i.unit)})`).join(' · ')}</p>
        </Link>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h2 className="font-bold">Orders by type</h2>
          <div className="mt-4 space-y-3">
            {Object.entries(byType).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between text-sm"><span className="font-semibold">{TYPE[k].icon} {TYPE[k].label}</span><span>{v.orders} · {money(v.sales, currency)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-stone-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${summary.grossSales ? (v.sales / summary.grossSales) * 100 : 0}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <h2 className="font-bold">Payments received</h2>
          <div className="mt-4 space-y-2 text-sm">
            {Object.entries(byMethod).map(([k, v]) => (
              <div key={k} className="flex justify-between"><span>{PAY_METHOD[k] || k}</span><span className="font-semibold">{money(v, currency)}</span></div>
            ))}
            <div className="flex justify-between border-t border-stone-100 pt-2 text-stone-500"><span>Discounts given</span><span>{money(summary.discounts, currency)}</span></div>
            <div className="flex justify-between text-stone-500"><span>Delivery fees</span><span>{money(summary.deliveryFees, currency)}</span></div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <h2 className="font-bold">Last 7 days</h2>
          <div className="mt-4"><Bars data={last7Days} valueKey="sales" labelKey="label" currency={currency} highlightLast /></div>
        </div>
        <div className="card p-5">
          <h2 className="font-bold">Best sellers today</h2>
          {topItems.length === 0 ? <p className="mt-4 text-sm text-stone-500">No orders yet today.</p> : (
            <ol className="mt-4 space-y-3">
              {topItems.map((t, i) => (
                <li key={t.name} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
                  <span className="flex-1 text-sm font-semibold">{t.name}</span>
                  <span className="text-right text-xs text-stone-500">{t.qty} sold<br />{money(t.revenue, currency)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <h2 className="font-bold">Sales by hour (today)</h2>
          <div className="mt-4"><Bars data={activeHours} valueKey="sales" labelKey="label" currency={currency} /></div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Latest orders</h2>
            <Link href="/admin/orders" className="text-sm font-semibold text-brand-600">All →</Link>
          </div>
          <ul className="mt-3 divide-y divide-stone-100">
            {recent.length === 0 && <li className="py-3 text-sm text-stone-500">No orders yet today.</li>}
            {recent.map((o) => (
              <li key={o.id} className="flex items-center justify-between py-2.5 text-sm">
                <span><b>{o.type === 'DINE_IN' ? `T${o.table?.number}` : `${TYPE[o.type].icon} ${o.customerName}`}</b> · #{o.id} <span className="text-stone-400">{clock(o.createdAt)}</span></span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[o.status].color}`}>{statusLabel(o)}</span>
                  <span className="font-semibold">{money(o.total, currency)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
