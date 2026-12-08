'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api, clearSession } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useSocket } from '@/lib/socket';
import { beep, timeAgo } from '@/lib/format';
import { AdminContext } from '@/lib/admin-context';

const NAV = [
  { section: 'Run' },
  { href: '/admin', label: 'Dashboard', icon: '📊', roles: ['ADMIN'] },
  { href: '/admin/orders', label: 'Orders & bills', icon: '🧾', roles: ['ADMIN', 'WAITER'] },
  { href: '/admin/pos', label: 'New order', icon: '➕', roles: ['ADMIN', 'WAITER'] },
  { href: '/kitchen', label: 'Kitchen screen', icon: '👨‍🍳', roles: ['ADMIN'] },
  { href: '/admin/tables', label: 'Tables & QR', icon: '🔳', roles: ['ADMIN', 'WAITER'] },
  { section: 'Grow' },
  { href: '/admin/customers', label: 'Customers', icon: '👥', roles: ['ADMIN', 'WAITER'] },
  { href: '/admin/feedback', label: 'Feedback', icon: '⭐', roles: ['ADMIN'], badge: 'feedback' },
  { href: '/admin/promos', label: 'Promo codes', icon: '🏷️', roles: ['ADMIN'] },
  { section: 'Control' },
  { href: '/admin/reports', label: 'Reports', icon: '📈', roles: ['ADMIN'] },
  { href: '/admin/closing', label: 'Day closing', icon: '💵', roles: ['ADMIN'] },
  { href: '/admin/inventory', label: 'Inventory', icon: '📦', roles: ['ADMIN'], badge: 'low' },
  { href: '/admin/audit', label: 'Audit log', icon: '🛡️', roles: ['ADMIN'] },
  { section: 'Setup' },
  { href: '/admin/menu', label: 'Menu & recipes', icon: '🍽️', roles: ['ADMIN'] },
  { href: '/admin/staff', label: 'Staff', icon: '🧑‍🍳', roles: ['ADMIN'] },
  { href: '/admin/settings', label: 'Settings', icon: '⚙️', roles: ['ADMIN'] },
];

export default function AdminLayout({ children }) {
  const user = useRequireAuth(['ADMIN', 'WAITER']);
  const pathname = usePathname();
  const router = useRouter();
  const [settings, setSettings] = useState(null);
  const [requests, setRequests] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lowCount, setLowCount] = useState(0);
  const [lowRatings, setLowRatings] = useState([]);
  const [listeners] = useState(() => new Set());

  const loadRequests = useCallback(() => api('/orders/requests/open').then(setRequests).catch(() => {}), []);

  useEffect(() => {
    if (!user) return;
    api('/menu/settings').then(setSettings).catch(() => {});
    api('/inventory/low').then((l) => setLowCount(l.length)).catch(() => {});
    loadRequests();
  }, [user, loadRequests]);

  // One socket for the whole admin area. Pages subscribe with `subscribe(fn)`.
  const connected = useSocket({
    'order:new': (o) => { beep(); listeners.forEach((fn) => fn('order:new', o)); },
    'order:updated': (o) => listeners.forEach((fn) => fn('order:updated', o)),
    'request:new': (r) => { beep(); setRequests((prev) => [...prev.filter((x) => x.id !== r.id), r]); },
    'request:resolved': (r) => setRequests((prev) => prev.filter((x) => x.id !== r.id)),
    'request:refresh': loadRequests,
    'inventory:low': (list) => { setLowCount(list.length); listeners.forEach((fn) => fn('inventory:low', list)); },
    'feedback:low': (f) => { beep(); setLowRatings((prev) => [...prev, f]); },
  }, { staff: true, onConnect: () => { if (user) loadRequests(); } });

  const subscribe = useCallback((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, [listeners]);

  async function resolve(id) {
    await api(`/orders/requests/${id}/resolve`, { method: 'PATCH' });
    setRequests((prev) => prev.filter((x) => x.id !== id));
  }

  if (!user) return null;
  // Show a section title only if this role can see at least one link under it
  const nav = [];
  let pendingSection = null;
  for (const n of NAV) {
    if (n.section) { pendingSection = n; continue; }
    if (!n.roles.includes(user.role)) continue;
    if (pendingSection) { nav.push(pendingSection); pendingSection = null; }
    nav.push(n);
  }

  return (
    <AdminContext.Provider value={{ user, settings, setSettings, subscribe, connected }}>
      <div className="min-h-screen lg:flex">
        {/* Sidebar */}
        <aside className={`no-print fixed inset-y-0 left-0 z-30 w-64 flex-none bg-ink-900 p-4 text-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <Link href="/" className="block px-2 py-3 text-xl font-extrabold">Table<span className="text-brand-500">Order</span></Link>
          <p className="px-2 text-xs text-stone-400">{settings?.name}</p>
          <nav className="mt-2 space-y-0.5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 210px)' }}>
            {nav.map((n) => {
              if (n.section) return <p key={n.section} className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-widest text-stone-500">{n.section}</p>;
              const active = n.href === '/admin' ? pathname === '/admin' : pathname.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold ${active ? 'bg-brand-600' : 'text-stone-300 hover:bg-white/10'}`}>
                  <span>{n.icon}</span>{n.label}
                  {n.badge === 'low' && lowCount > 0 && <span className="ml-auto rounded-full bg-red-500 px-2 text-xs font-bold text-white" title="Ingredients running low">{lowCount}</span>}
                  {n.badge === 'feedback' && lowRatings.length > 0 && <span className="ml-auto rounded-full bg-red-500 px-2 text-xs font-bold text-white" title="New unhappy guests">{lowRatings.length}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="absolute inset-x-4 bottom-4 rounded-xl bg-white/5 p-3 text-sm">
            <p className="font-semibold">{user.name}</p>
            <p className="text-xs text-stone-400">{user.role.toLowerCase()}</p>
            <button onClick={() => { clearSession(); router.replace('/login'); }} className="mt-2 text-xs font-semibold text-brand-200 hover:underline">Log out</button>
          </div>
        </aside>
        {menuOpen && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />}

        <div className="min-w-0 flex-1">
          <header className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur lg:px-8">
            <button className="btn-ghost px-3 py-1.5 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu">☰</button>
            <span className={`ml-auto flex items-center gap-1.5 text-xs font-semibold ${connected ? 'text-emerald-600' : 'text-red-600'}`}>
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-red-500'}`} />{connected ? 'Live' : 'Reconnecting…'}
            </span>
          </header>

          {lowRatings.length > 0 && user.role === 'ADMIN' && (
            <div className="no-print space-y-2 px-4 pt-4 lg:px-8">
              {lowRatings.map((f, i) => (
                <div key={i} className="flex items-center justify-between rounded-xl bg-red-600 px-4 py-3 text-white">
                  <span className="font-semibold">😟 {f.rating}★ from {f.table ? `table ${f.table}` : f.customerName || 'a guest'} (order #{f.orderId}){f.comment && `: “${f.comment}”`}</span>
                  <span className="flex gap-2">
                    <Link href="/admin/feedback" onClick={() => setLowRatings([])} className="btn bg-white/20 px-3 py-1.5 text-white hover:bg-white/30">View</Link>
                    <button onClick={() => setLowRatings((p) => p.filter((_, j) => j !== i))} className="btn bg-white/20 px-3 py-1.5 text-white hover:bg-white/30">Dismiss</button>
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Guests calling the waiter / asking for the bill */}
          {requests.length > 0 && (
            <div className="no-print space-y-2 px-4 pt-4 lg:px-8">
              {requests.map((r) => (
                <div key={r.id} className="flash flex items-center justify-between rounded-xl bg-brand-600 px-4 py-3 text-white">
                  <span className="font-semibold">
                    {r.type === 'BILL' ? '🧾' : '🔔'} Table {r.table?.number} {r.type === 'BILL' ? 'wants the bill' : 'is calling a waiter'}
                    <span className="ml-2 text-xs font-normal opacity-80">{timeAgo(r.createdAt)}</span>
                  </span>
                  <button onClick={() => resolve(r.id)} className="btn bg-white/20 px-3 py-1.5 text-white hover:bg-white/30">Done</button>
                </div>
              ))}
            </div>
          )}

          <main className="p-4 lg:p-8">{children}</main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
