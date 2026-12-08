'use client';
// Kitchen Display Screen: new orders appear instantly, cooks move them New -> Preparing -> Ready
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, clearSession } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useSocket } from '@/lib/socket';
import { timeAgo, nextStatus, nextLabel, beep, TYPE, qtyLabel } from '@/lib/format';

// Prints a kitchen ticket through a hidden frame (no new window needed)
function printTicket(id) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px';
  f.src = `/kitchen/ticket/${id}?print=1`;
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 60000);
}

const COLUMNS = [
  { status: 'PENDING', title: 'New', accent: 'border-amber-400' },
  { status: 'PREPARING', title: 'Preparing', accent: 'border-blue-400' },
  { status: 'READY', title: 'Ready / pickup', accent: 'border-emerald-400' },
];
const LATE_MINUTES = 15;

export default function Kitchen() {
  const user = useRequireAuth(['ADMIN', 'KITCHEN']);
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const [flash, setFlash] = useState(new Set());
  const [now, setNow] = useState(Date.now());
  const [stockOpen, setStockOpen] = useState(false);
  const [menu, setMenu] = useState([]);
  const [sound, setSound] = useState(true);
  const [error, setError] = useState('');
  const [low, setLow] = useState([]);
  const [autoPrint, setAutoPrint] = useState(false);
  useEffect(() => { try { setAutoPrint(localStorage.getItem('autoPrint') === '1'); } catch { /* ignore */ } }, []);
  const toggleAutoPrint = () => setAutoPrint((v) => { try { localStorage.setItem('autoPrint', v ? '0' : '1'); } catch { /* ignore */ } return !v; });

  const load = useCallback(() => {
    api('/orders?scope=active')
      .then((list) => setOrders(list.filter((o) => ['PENDING', 'PREPARING', 'READY'].includes(o.status))))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!user) return;
    load();
    api('/inventory/low').then(setLow).catch(() => {});
  }, [user, load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  const upsert = (order) => setOrders((prev) => {
    const rest = prev.filter((o) => o.id !== order.id);
    return ['PENDING', 'PREPARING', 'READY'].includes(order.status) ? [...rest, order] : rest;
  });

  const connected = useSocket({
    'order:new': (order) => {
      upsert(order);
      if (autoPrint) printTicket(order.id);
      if (sound) beep();
      setFlash((s) => new Set(s).add(order.id));
      setTimeout(() => setFlash((s) => { const n = new Set(s); n.delete(order.id); return n; }), 5000);
    },
    'order:updated': (order) => {
      upsert(order);
      // Highlight orders the waiter or guest changed
      if (order.editedAt && Date.now() - new Date(order.editedAt).getTime() < 5000) {
        if (sound) beep();
        setFlash((s) => new Set(s).add(order.id));
        setTimeout(() => setFlash((s) => { const n = new Set(s); n.delete(order.id); return n; }), 5000);
      }
    },
    'inventory:low': setLow,
  }, { staff: true, onConnect: () => user && load() });

  async function advance(order, status) {
    try {
      upsert(await api(`/orders/${order.id}/status`, { method: 'PATCH', body: { status } }));
    } catch (e) { setError(e.message); }
  }

  async function openStock() {
    setStockOpen(true);
    setMenu(await api('/menu/categories'));
  }

  async function toggleItem(item) {
    const updated = await api(`/menu/items/${item.id}/availability`, { method: 'PATCH', body: { available: !item.available } });
    setMenu((m) => m.map((c) => ({ ...c, items: c.items.map((i) => (i.id === updated.id ? updated : i)) })));
  }

  if (!user) return null;
  const sorted = [...orders].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  return (
    <main className="min-h-screen bg-ink-900 text-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-extrabold">👨‍🍳 Kitchen</h1>
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${connected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-red-400'}`} />{connected ? 'Live' : 'Reconnecting…'}
          </span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setSound(!sound); if (!sound) beep(); }} className="btn bg-white/10 text-white hover:bg-white/20">{sound ? '🔊 Sound on' : '🔇 Sound off'}</button>
          <button onClick={toggleAutoPrint} className={`btn text-white ${autoPrint ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-white/10 hover:bg-white/20'}`} title="Print a ticket for every new order">🖨 Auto-print {autoPrint ? 'on' : 'off'}</button>
          <button onClick={openStock} className="btn bg-white/10 text-white hover:bg-white/20">Out of stock</button>
          {user.role === 'ADMIN' && <button onClick={() => router.push('/admin')} className="btn bg-white/10 text-white hover:bg-white/20">Dashboard</button>}
          <button onClick={() => { clearSession(); router.replace('/login'); }} className="btn bg-white/10 text-white hover:bg-white/20">Logout</button>
        </div>
      </header>

      {low.length > 0 && (
        <p className="mx-5 mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-100">
          ⚠️ Running low: {low.map((i) => `${i.name} (${qtyLabel(i.stock, i.unit)})`).join(' · ')}
        </p>
      )}
      {error && <p className="mx-5 mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-200" onClick={() => setError('')}>{error}</p>}

      <div className="grid gap-4 p-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = sorted.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className="rounded-2xl bg-white/5 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-bold uppercase tracking-wider text-stone-300">
                {col.title}<span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white">{list.length}</span>
              </h2>
              <div className="space-y-3">
                {list.length === 0 && <p className="py-8 text-center text-sm text-stone-500">Nothing here</p>}
                {list.map((o) => {
                  const mins = (now - new Date(o.createdAt).getTime()) / 60000;
                  const late = mins > LATE_MINUTES && o.status !== 'READY';
                  return (
                    <article key={o.id} className={`rounded-xl border-l-4 bg-white p-4 text-ink-900 ${col.accent} ${flash.has(o.id) ? 'flash' : ''}`}>
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-2xl font-extrabold">{o.type === 'DINE_IN' ? `Table ${o.table?.number}` : o.customerName}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                            Order #{o.id}
                            {o.type !== 'DINE_IN' && <span className={`rounded px-1.5 py-0.5 font-bold ${TYPE[o.type].color}`}>{TYPE[o.type].icon} {TYPE[o.type].label.toUpperCase()}</span>}
                            {o.editedAt && <span className="rounded bg-brand-100 px-1.5 py-0.5 font-bold text-brand-700">EDITED</span>}
                          </p>
                        </div>
                        <span className={`rounded-lg px-2 py-1 text-xs font-bold ${late ? 'bg-red-100 text-red-700' : 'bg-stone-100 text-stone-600'}`}>
                          ⏱ {timeAgo(o.createdAt, now)}
                        </span>
                      </div>
                      <ul className="mt-3 space-y-1.5">
                        {o.items.map((i) => (
                          <li key={i.id}>
                            <span className="text-lg font-bold">{i.qty}×</span> <span className="font-semibold">{i.name}</span>
                            {i.options?.length > 0 && <p className="ml-6 text-sm font-semibold text-blue-700">{i.options.map((op) => op.name).join(' · ')}</p>}
                            {i.note && <p className="ml-6 text-sm font-medium text-brand-700">↳ {i.note}</p>}
                          </li>
                        ))}
                      </ul>
                      {o.note && <p className="mt-2 rounded-lg bg-brand-50 px-2.5 py-1.5 text-sm text-brand-700">📝 {o.note}</p>}
                      <div className="mt-3 flex gap-2">
                        <button onClick={() => advance(o, nextStatus(o))} className="btn-dark flex-1 py-3">{nextLabel(o)} →</button>
                        <button onClick={() => printTicket(o.id)} className="btn-ghost px-3" aria-label="Print ticket" title="Print ticket">🖨</button>
                        {o.status === 'PENDING' && (
                          <button onClick={() => window.confirm(`Cancel order #${o.id}?`) && advance(o, 'CANCELLED')} className="btn-danger">Cancel</button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {stockOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-black/50" onClick={() => setStockOpen(false)}>
          <aside className="h-full w-full max-w-sm overflow-y-auto bg-white p-5 text-ink-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Item availability</h2>
              <button onClick={() => setStockOpen(false)} className="btn-ghost px-3 py-1.5">Close</button>
            </div>
            <p className="mt-1 text-sm text-stone-500">Turned-off items disappear from the guest menu. Dishes also show as sold out automatically when ingredients run out.</p>
            {menu.map((c) => (
              <div key={c.id} className="mt-5">
                <h3 className="label">{c.name}</h3>
                {c.items.map((i) => (
                  <label key={i.id} className="flex cursor-pointer items-center justify-between border-b border-stone-100 py-2.5 text-sm">
                    <span className={i.available ? '' : 'text-stone-400 line-through'}>
                      {i.name}
                      {i.left != null && <span className={`ml-2 text-xs font-bold ${i.left <= 5 ? 'text-red-600' : 'text-stone-400'}`}>{i.left === 0 ? 'no stock' : `${i.left} left`}</span>}
                    </span>
                    <input type="checkbox" checked={i.available} onChange={() => toggleItem(i)} className="h-5 w-5 accent-brand-600" />
                  </label>
                ))}
              </div>
            ))}
          </aside>
        </div>
      )}
    </main>
  );
}
