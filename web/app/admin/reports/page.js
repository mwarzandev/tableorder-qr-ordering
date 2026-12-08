'use client';
// Reports for any date range + Excel (CSV) download
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { download } from '@/lib/download';
import { money, TYPE, PAY_METHOD } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';

const ymd = (d) => d.toLocaleDateString('en-CA');
function preset(key) {
  const now = new Date();
  const d = (y, m, day) => new Date(y, m, day);
  const t = d(now.getFullYear(), now.getMonth(), now.getDate());
  switch (key) {
    case 'today': return [t, t];
    case 'yesterday': { const y = d(t.getFullYear(), t.getMonth(), t.getDate() - 1); return [y, y]; }
    case '7': return [d(t.getFullYear(), t.getMonth(), t.getDate() - 6), t];
    case '30': return [d(t.getFullYear(), t.getMonth(), t.getDate() - 29), t];
    case 'month': return [d(t.getFullYear(), t.getMonth(), 1), t];
    case 'lastmonth': return [d(t.getFullYear(), t.getMonth() - 1, 1), d(t.getFullYear(), t.getMonth(), 0)];
    default: return [t, t];
  }
}
const PRESETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month'], ['lastmonth', 'Last month']];

function Stat({ label, value, hint }) {
  return <div className="card p-4"><p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p><p className="mt-1 text-2xl font-extrabold">{value}</p>{hint && <p className="text-xs text-stone-500">{hint}</p>}</div>;
}

function Table({ title, rows, cols }) {
  return (
    <div className="card overflow-hidden">
      <h2 className="border-b border-stone-100 px-4 py-3 font-bold">{title}</h2>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-stone-100">
          {rows.length === 0 && <tr><td className="px-4 py-3 text-stone-500">No data</td></tr>}
          {rows.map((r, i) => <tr key={i}>{cols.map((c, j) => <td key={j} className={`px-4 py-2 ${j ? 'text-right' : 'font-semibold'}`}>{c(r)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export default function Reports() {
  useRequireAuth(['ADMIN']);
  const { settings } = useAdmin();
  const c = settings?.currency || 'Rs';
  const [range, setRange] = useState(() => preset('7').map(ymd));
  const [active, setActive] = useState('7');
  const [rep, setRep] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    api(`/analytics/range?from=${range[0]}&to=${range[1]}`).then(setRep).catch((e) => setError(e.message));
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const max = Math.max(1, ...(rep?.byDay || []).map((d) => d.sales));
  const s = rep?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Reports</h1>
          <p className="text-sm text-stone-500">Sales for any period. Download opens in Excel or Google Sheets.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => download(`/analytics/range.csv?type=orders&from=${range[0]}&to=${range[1]}`, `orders-${range[0]}-${range[1]}.csv`).catch((e) => setError(e.message))}>⬇ Orders (Excel)</button>
          <button className="btn-ghost" onClick={() => download(`/analytics/range.csv?type=items&from=${range[0]}&to=${range[1]}`, `items-${range[0]}-${range[1]}.csv`).catch((e) => setError(e.message))}>⬇ Items (Excel)</button>
        </div>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-3">
        {PRESETS.map(([k, label]) => (
          <button key={k} onClick={() => { setActive(k); setRange(preset(k).map(ymd)); }} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${active === k ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>{label}</button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-sm">
          <input type="date" className="input w-auto py-1.5" value={range[0]} max={range[1]} onChange={(e) => { setActive(''); setRange([e.target.value, range[1]]); }} aria-label="From" />
          to
          <input type="date" className="input w-auto py-1.5" value={range[1]} min={range[0]} onChange={(e) => { setActive(''); setRange([range[0], e.target.value]); }} aria-label="To" />
        </span>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!rep ? <p className="text-stone-500">Loading…</p> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Net sales" value={money(s.netSales, c)} hint={`${s.orders} orders · gross ${money(s.grossSales, c)}`} />
            <Stat label="Average order" value={money(s.avgOrder, c)} hint={`Tax ${money(s.tax, c)} · delivery ${money(s.deliveryFees, c)}`} />
            <Stat label="Discounts & points" value={money(s.discounts + s.pointsRedeemed, c)} hint={`Refunds ${money(s.refunds, c)}`} />
            <Stat label="Guest rating" value={s.avgRating ? `${s.avgRating} ★` : '—'} hint={`${s.ratings} ratings · ${s.cancelled} cancelled (${money(s.cancelledValue, c)})`} />
          </div>

          <div className="card p-5">
            <h2 className="font-bold">Sales by day</h2>
            <div className="mt-4 flex h-48 items-end gap-1 overflow-x-auto">
              {rep.byDay.map((d) => (
                <div key={d.date} className="group flex h-full min-w-[18px] flex-1 flex-col items-center justify-end" title={`${d.date}: ${money(d.sales, c)} (${d.orders} orders)`}>
                  <div className="w-full rounded-t bg-brand-500" style={{ height: `${Math.max(1, (d.sales / max) * 100)}%` }} />
                  {rep.byDay.length <= 14 && <span className="mt-1 text-[10px] text-stone-500">{d.date.slice(8)}</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Table title="Best selling items" rows={rep.byItem.slice(0, 12)} cols={[(r) => r.name, (r) => `${r.qty} sold`, (r) => money(r.revenue, c)]} />
            <div className="space-y-4">
              <Table title="By category" rows={rep.byCategory} cols={[(r) => r.name, (r) => `${r.qty} items`, (r) => money(r.revenue, c)]} />
              <Table title="By order type" rows={Object.entries(rep.byType)} cols={[([k]) => `${TYPE[k].icon} ${TYPE[k].label}`, ([, v]) => `${v.orders} orders`, ([, v]) => money(v.sales, c)]} />
              <Table title="Payments" rows={Object.entries(rep.byMethod)} cols={[([k]) => PAY_METHOD[k] || k, () => '', ([, v]) => money(v, c)]} />
              <Table title="Who took the orders" rows={rep.byStaff} cols={[(r) => r.name, (r) => `${r.orders} orders`, (r) => money(r.sales, c)]} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
