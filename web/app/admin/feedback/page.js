'use client';
// Guest ratings. Low ratings come to the owner first, so problems are fixed before a public review.
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { clock, TYPE } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { waLink } from '@/lib/whatsapp';

export default function Feedback() {
  useRequireAuth(['ADMIN']);
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  useEffect(() => { api('/admin/feedback').then(setData).catch(() => {}); }, []);
  if (!data) return <p className="text-stone-500">Loading…</p>;
  const list = data.list.filter((o) => filter === 'all' || (filter === 'low' ? o.rating <= 3 : o.rating >= 4));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold">Guest feedback</h1>
        <p className="text-sm text-stone-500">Guests rate their order after it’s served. 4–5 stars are invited to review you on Google; 1–3 stars come here so you can make it right.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="card p-5 text-center"><p className="text-xs font-semibold uppercase text-stone-500">Average</p><p className="text-4xl font-extrabold text-amber-500">{data.avg ?? '—'} ★</p><p className="text-sm text-stone-500">{data.count} ratings</p></div>
        <div className="card p-5 md:col-span-2">
          {data.dist.map((d) => (
            <div key={d.stars} className="flex items-center gap-3 text-sm">
              <span className="w-10">{d.stars} ★</span>
              <div className="h-2 flex-1 rounded-full bg-stone-100"><div className={`h-2 rounded-full ${d.stars <= 3 ? 'bg-red-400' : 'bg-amber-400'}`} style={{ width: `${data.count ? (d.count / data.count) * 100 : 0}%` }} /></div>
              <span className="w-8 text-right text-stone-500">{d.count}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        {[['all', 'All'], ['low', 'Unhappy (1–3)'], ['high', 'Happy (4–5)']].map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${filter === k ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>{l}</button>)}
      </div>
      <div className="space-y-3">
        {list.map((o) => (
          <div key={o.id} className={`card p-4 ${o.rating <= 3 ? 'ring-red-200' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-lg ${o.rating <= 3 ? 'text-red-500' : 'text-amber-500'}`}>{'★'.repeat(o.rating)}<span className="text-stone-300">{'★'.repeat(5 - o.rating)}</span></span>
              <span className="text-xs text-stone-500">#{o.id} · {TYPE[o.type].label}{o.table ? ` · Table ${o.table.number}` : ''} · {new Date(o.feedbackAt).toLocaleDateString('en-GB')} {clock(o.feedbackAt)}</span>
            </div>
            {o.feedback && <p className="mt-1 font-medium">“{o.feedback}”</p>}
            <p className="mt-1 text-xs text-stone-500">{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</p>
            {o.rating <= 3 && (o.customer?.phone || o.customerPhone) && (
              <a className="btn-ghost mt-2 px-3 py-1.5 text-xs" target="_blank" rel="noopener noreferrer"
                href={waLink(o.customer?.phone || o.customerPhone, `Assalam o Alaikum ${o.customerName || ''}, we are sorry your order #${o.id} was not up to the mark. We would like to make it right.`)}>Apologise on WhatsApp</a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
