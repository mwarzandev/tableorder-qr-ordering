'use client';
// Secret link for one order: live status, edit / cancel before cooking, pay online or switch to cash
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useSocket } from '@/lib/socket';
import { money } from '@/lib/format';
import OrderCard from '@/components/guest/OrderCard';
import PayOnline from '@/components/PayOnline';
import MenuBrowser from '@/components/guest/MenuBrowser';
import CartPanel, { BillLines } from '@/components/guest/CartPanel';
import { useCart, totals } from '@/components/guest/useCart';
import { useLang } from '@/lib/i18n';

export default function Track() {
  const { token } = useParams();
  const [order, setOrder] = useState(null);
  const [settings, setSettings] = useState(null);
  const [modes, setModes] = useState({});
  const [error, setError] = useState('');
  const [paySheet, setPaySheet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editView, setEditView] = useState('cart');
  const [menu, setMenu] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const editCart = useCart(`edit-track:${token}`, menu);
  const lang = useLang();

  const load = useCallback(() => api(`/public/track/${token}`, { auth: false })
    .then((r) => { setOrder(r.order); setSettings(r.settings); })
    .catch((e) => setError(e.message)), [token]);

  useEffect(() => {
    load();
    api('/public/config', { auth: false }).then((c) => setModes(c.payments)).catch(() => {});
  }, [load]);

  const connected = useSocket({ 'order:updated': (o) => setOrder((prev) => (prev && o.id === prev.id ? o : prev)) },
    { onConnect: (s) => s.emit('order:track', { trackToken: token }) });
  useEffect(() => { if (connected) load(); }, [connected, load]);

  if (error) return <main className="flex min-h-screen items-center justify-center p-8 text-center font-bold">{error}</main>;
  if (!order) return <main className="flex min-h-screen items-center justify-center text-stone-500">Loading your order…</main>;
  const currency = settings.currency;

  async function act(fn, okMsg) {
    setBusy(true);
    setMsg('');
    try { setOrder(await fn()); if (okMsg) setMsg(okMsg); } catch (e) { setMsg(e.message); }
    setBusy(false);
  }

  async function startEdit() {
    const m = await api('/public/menu', { auth: false });
    setMenu(m);
    editCart.replace(order.items);
    setEditView('cart');
    setEditing(true);
  }

  async function saveEdit() {
    await act(() => api(`/public/track/${token}`, { method: 'PUT', auth: false, body: { items: editCart.payload } }), 'Order updated ✓');
    setEditing(false);
  }

  if (editing) {
    const t = totals({ subtotal: editCart.subtotal, taxPercent: settings.taxPercent, deliveryFee: order.deliveryFee });
    return (
      <main className="mx-auto min-h-screen max-w-lg bg-white pb-28 shadow-sm">
        <header className="flex items-center justify-between bg-ink-900 px-5 py-4 text-white">
          <h1 className="font-extrabold">Change order #{order.id}</h1>
          <button onClick={() => setEditing(false)} className="text-sm font-semibold text-brand-200">Cancel</button>
        </header>
        <div className="grid grid-cols-2 gap-2 p-4 pb-0 text-sm font-semibold">
          <button onClick={() => setEditView('cart')} className={`rounded-xl py-2 ${editView === 'cart' ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>Your items</button>
          <button onClick={() => setEditView('menu')} className={`rounded-xl py-2 ${editView === 'menu' ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>+ Add dishes</button>
        </div>
        {editView === 'menu'
          ? <MenuBrowser menu={menu} cart={editCart} currency={currency} lang={lang} />
          : (
            <section className="p-4">
              <CartPanel cart={editCart} currency={currency} showPromo={false}
                lang={lang} maxFor={(item) => (item.left == null ? 50 : item.left + order.items.filter((i) => i.menuItemId === item.id).reduce((x, i) => x + i.qty, 0))} />
              {editCart.lines.length > 0 && <div className="mt-4"><BillLines t={t} currency={currency} taxPercent={settings.taxPercent} /></div>}
              {order.promoCode && <p className="mt-2 text-xs text-stone-500">Your discount is recalculated after saving.</p>}
            </section>
          )}
        <div className="fixed inset-x-0 bottom-0 mx-auto max-w-lg p-4">
          <button onClick={saveEdit} disabled={busy || editCart.count === 0} className="btn-dark w-full rounded-2xl py-4 text-base shadow-lg">
            {editCart.count === 0 ? 'Add at least one dish' : `Save changes · ${money(t.total, currency)}`}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-lg bg-white pb-10 shadow-sm">
      <header className="bg-ink-900 px-5 pb-5 pt-6 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-brand-200">Your order</p>
        <h1 className="text-2xl font-extrabold">{settings.name}</h1>
        <p className="mt-1 text-sm text-stone-300">{order.customerName && `${order.customerName} · `}Keep this page open to follow your order live.</p>
      </header>
      <section className="space-y-4 p-4">
        {msg && <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm font-semibold">{msg}</p>}
        <OrderCard order={order} currency={currency} taxPercent={settings.taxPercent} busy={busy} lang={lang}
          reviewUrl={settings.googleReviewUrl}
          onRate={(rating, comment) => act(() => api(`/public/track/${token}/feedback`, { method: 'POST', auth: false, body: { rating, comment } }), rating <= 3 ? 'Sorry about that. The manager has been told and will look into it.' : 'Thank you! 🙏')}
          onPay={order.paymentStatus === 'UNPAID' && order.status !== 'CANCELLED' ? () => setPaySheet(true) : null}
          onPayCash={() => act(() => api(`/public/track/${token}/pay-cash`, { method: 'POST', auth: false }), 'Your order was sent to the kitchen. Pay cash when you get it.')}
          onEdit={startEdit}
          onCancel={() => window.confirm('Cancel this order?') && act(() => api(`/public/track/${token}/cancel`, { method: 'POST', auth: false }), 'Order cancelled')} />
        {order.status === 'AWAITING_PAYMENT' && (
          <p className="rounded-xl bg-purple-50 p-3 text-sm text-purple-900">Your order goes to the kitchen as soon as it is paid. Unpaid online orders are cancelled after 30 minutes.</p>
        )}
        <p className="text-center text-xs text-stone-400">Save this link to check your order later.</p>
        <Link href="/order" className="btn-ghost w-full">Order something else</Link>
      </section>
      {paySheet && <PayOnline amount={order.total} currency={currency} modes={modes} target={{ trackToken: token }} onClose={() => setPaySheet(false)} />}
    </main>
  );
}
