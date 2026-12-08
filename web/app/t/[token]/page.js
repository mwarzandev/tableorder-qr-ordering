'use client';
// Guest page opened by scanning the table QR: menu -> cart -> order -> live status -> pay -> rate
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useSocket } from '@/lib/socket';
import { useLang, LangToggle } from '@/lib/i18n';
import { money } from '@/lib/format';
import MenuBrowser from '@/components/guest/MenuBrowser';
import CartPanel, { BillLines } from '@/components/guest/CartPanel';
import OrderCard from '@/components/guest/OrderCard';
import PayOnline from '@/components/PayOnline';
import { useCart, usePromo, totals } from '@/components/guest/useCart';

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

export default function GuestMenu() {
  const { token } = useParams();
  const lang = useLang();
  const { t, ur } = lang;
  const [info, setInfo] = useState(null);
  const [config, setConfig] = useState(null);
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState('');
  const [view, setView] = useState('menu');
  const [orders, setOrders] = useState([]);
  const [placing, setPlacing] = useState(false);
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState('');
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState(null);
  const [paySheet, setPaySheet] = useState(false);

  const ordersKey = `orders:${token}`;
  const newCart = useCart(`cart:${token}`, menu);
  const editCart = useCart(`edit:${token}`, menu);
  const cart = editing ? editCart : newCart;
  const promo = usePromo(newCart.subtotal);
  const s = info?.settings;
  const currency = s?.currency || 'Rs';
  const taxPercent = s?.taxPercent || 0;

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3000); };
  const loadMenu = useCallback(() => api('/public/menu', { auth: false }).then(setMenu).catch(() => {}), []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'orders') setView('orders');
    setPhone(load('customer', {}).customerPhone || '');
  }, []);

  useEffect(() => {
    Promise.all([api(`/public/table/${token}`, { auth: false }), api('/public/menu', { auth: false }), api('/public/config', { auth: false })])
      .then(([tb, m, c]) => { setInfo(tb); setMenu(m); setConfig(c); })
      .catch((e) => setError(e.message));
  }, [token]);

  const refreshOrders = useCallback(async () => {
    const ids = load(ordersKey, []);
    const list = await Promise.all(ids.map((id) => api(`/public/orders/${id}?token=${token}`, { auth: false }).catch(() => null)));
    const valid = list.filter(Boolean);
    store(ordersKey, valid.map((o) => o.id));
    setOrders(valid.sort((a, b) => b.id - a.id));
  }, [ordersKey, token]);
  useEffect(() => { refreshOrders(); }, [refreshOrders]);

  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const socketRef = useRef(null);
  const trackAll = useCallback((socket) => {
    ordersRef.current.forEach((o) => socket.emit('order:track', { orderId: o.id, tableToken: token }));
  }, [token]);
  useSocket({
    'order:updated': (order) => {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      if (order.status === 'READY') showToast(`Order #${order.id} is ready! 🎉`);
    },
    'menu:changed': loadMenu,
  }, { onConnect: (sock) => { socketRef.current = sock; trackAll(sock); } });
  useEffect(() => { if (socketRef.current?.connected) trackAll(socketRef.current); }, [orders.length, trackAll]);

  const tt = editing
    ? totals({ subtotal: editCart.subtotal, taxPercent })
    : totals({ subtotal: newCart.subtotal, discount: promo.discount, taxPercent });

  async function placeOrder() {
    setPlacing(true);
    try {
      if (editing) {
        const updated = await api(`/public/track/${editing.trackToken}`, { method: 'PUT', auth: false, body: { items: editCart.payload } });
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        editCart.clear();
        setEditing(null);
        showToast('Order updated ✓');
      } else {
        const order = await api('/public/orders', {
          method: 'POST', auth: false,
          body: { tableToken: token, note, promoCode: promo.applied?.code, items: newCart.payload, customerPhone: phone.trim() || undefined },
        });
        if (phone.trim()) store('customer', { ...load('customer', {}), customerPhone: phone.trim() });
        store(ordersKey, [order.id, ...load(ordersKey, [])]);
        setOrders((prev) => [order, ...prev]);
        socketRef.current?.emit('order:track', { orderId: order.id, tableToken: token });
        newCart.clear();
        promo.remove();
        setNote('');
      }
      setView('orders');
      loadMenu();
    } catch (e) {
      showToast(e.message);
      loadMenu();
    } finally {
      setPlacing(false);
    }
  }

  async function cancelOrder(order) {
    if (!window.confirm(`Cancel order #${order.id}?`)) return;
    try {
      const updated = await api(`/public/track/${order.trackToken}/cancel`, { method: 'POST', auth: false });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      loadMenu();
    } catch (e) { showToast(e.message); }
  }

  async function rate(order, rating, comment) {
    try {
      const updated = await api(`/public/track/${order.trackToken}/feedback`, { method: 'POST', auth: false, body: { rating, comment } });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (e) { showToast(e.message); }
  }

  async function request(type) {
    try {
      await api('/public/requests', { method: 'POST', auth: false, body: { tableToken: token, type } });
      showToast(type === 'BILL' ? 'Bill requested. Staff is on the way.' : 'Waiter has been called.');
    } catch (e) { showToast(e.message); }
  }

  if (error) return <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center"><div className="text-5xl">🍽️</div><h1 className="mt-4 text-xl font-bold">{error}</h1></main>;
  if (!info) return <main className="flex min-h-screen items-center justify-center text-stone-500">Loading menu…</main>;

  const unpaidTotal = orders.filter((o) => o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED').reduce((sum, o) => sum + o.total, 0);
  const maxFor = (item) => (item.left == null ? 50 : item.left + (editing?.items.filter((i) => i.menuItemId === item.id).reduce((x, i) => x + i.qty, 0) || 0));

  return (
    <main className={`mx-auto min-h-screen max-w-lg bg-white pb-28 shadow-sm ${ur ? 'font-urdu' : ''}`}>
      <header className="bg-ink-900 px-5 pb-5 pt-6 text-white" dir={ur ? 'rtl' : 'ltr'}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-200">{t('Welcome to')}</p>
            <h1 className="text-2xl font-extrabold">{ur && s.nameUr ? s.nameUr : s.name}</h1>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="rounded-xl bg-brand-600 px-3 py-1.5 text-sm font-bold">{t('Table')} {info.table.number}</span>
            <LangToggle lang={lang.lang} setLang={lang.setLang} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-xs font-semibold">
          <button onClick={() => setView('menu')} className={`rounded-xl py-2.5 ${view === 'menu' ? 'bg-white text-ink-900' : 'bg-white/10'}`}>{t('Menu')}</button>
          <button onClick={() => { setView('orders'); refreshOrders(); }} className={`rounded-xl py-2.5 ${view === 'orders' ? 'bg-white text-ink-900' : 'bg-white/10'}`}>
            {t('My orders')} {orders.length > 0 && `(${orders.length})`}
          </button>
          <button onClick={() => request('WAITER')} className="rounded-xl bg-white/10 py-2.5">🔔 {t('Call waiter')}</button>
        </div>
      </header>

      {editing && view !== 'orders' && (
        <div className="flex items-center justify-between bg-brand-50 px-4 py-2.5 text-sm">
          <span className="font-semibold text-brand-700">Editing order #{editing.id}</span>
          <button onClick={() => { setEditing(null); editCart.clear(); setView('orders'); }} className="font-semibold text-stone-500 underline">Stop editing</button>
        </div>
      )}

      {view === 'menu' && <MenuBrowser menu={menu} cart={cart} currency={currency} lang={lang} />}

      {view === 'cart' && (
        <section className="p-4" dir={ur ? 'rtl' : 'ltr'}>
          <button onClick={() => setView('menu')} className="text-sm font-semibold text-brand-600">← {editing ? 'Add more dishes' : t('Back to menu')}</button>
          <h2 className="mt-3 text-xl font-extrabold">{editing ? `Change order #${editing.id}` : t('Your order')}</h2>
          <CartPanel cart={cart} promo={promo} currency={currency} showPromo={!editing} maxFor={maxFor} lang={lang} />
          {cart.lines.length > 0 && (
            <>
              {!editing && (
                <>
                  <label className="label mt-4" htmlFor="ordernote">{t('Note for the whole order')}</label>
                  <textarea id="ordernote" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                  {config?.settings.loyaltyEnabled && (
                    <>
                      <label className="label mt-4" htmlFor="ph">{t('Phone number (optional)')}</label>
                      <input id="ph" className="input" inputMode="tel" placeholder="03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
                      <p className="mt-1 text-xs text-stone-500">{t('Earn points and get your bill on WhatsApp')} · {config.settings.pointsPer100} pts / Rs 100</p>
                    </>
                  )}
                </>
              )}
              <div className="mt-5"><BillLines t={tt} currency={currency} taxPercent={taxPercent} promoCode={promo.applied?.code} lang={lang} /></div>
              {editing?.promoCode && <p className="mt-2 text-xs text-stone-500">Your discount is recalculated after saving.</p>}
            </>
          )}
        </section>
      )}

      {view === 'orders' && (
        <section className="p-4">
          <h2 className="text-xl font-extrabold" dir={ur ? 'rtl' : 'ltr'}>{t('My orders')}</h2>
          {orders.length === 0 && <p className="mt-6 text-center text-stone-500">You haven’t ordered yet.</p>}
          <div className="mt-4 space-y-4">
            {orders.map((o) => (
              <OrderCard key={o.id} order={o} currency={currency} taxPercent={taxPercent} busy={placing} lang={lang}
                reviewUrl={s.googleReviewUrl}
                onEdit={() => { editCart.replace(o.items); setEditing(o); setView('cart'); }}
                onCancel={() => cancelOrder(o)}
                onRate={(r, c) => rate(o, r, c)} />
            ))}
          </div>
          {unpaidTotal > 0 && (
            <div className="mt-6 rounded-2xl bg-ink-900 p-4 text-white" dir={ur ? 'rtl' : 'ltr'}>
              <div className="flex justify-between font-bold"><span>{t('Table bill to pay')}</span><span>{money(unpaidTotal, currency)}</span></div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => setPaySheet(true)} className="btn-primary">💳 {t('Pay online')}</button>
                <button onClick={() => request('BILL')} className="btn bg-white/10 text-white hover:bg-white/20">🧾 {t('Ask for bill')}</button>
              </div>
            </div>
          )}
          <button onClick={() => setView('menu')} className="btn-ghost mt-4 w-full">+ {t('Order more')}</button>
        </section>
      )}

      {cart.count > 0 && view !== 'orders' && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg p-4">
          {view === 'menu' ? (
            <button key="view-cart" type="button" onClick={() => setView('cart')} className="btn-primary w-full justify-between rounded-2xl px-5 py-4 text-base shadow-lg">
              <span className="rounded-lg bg-white/20 px-2 py-0.5 text-sm">{cart.count}</span>
              <span>{editing ? 'Review changes' : t('View cart')}</span>
              <span>{money(cart.subtotal, currency)}</span>
            </button>
          ) : (
            <button key="place-order" type="button" onClick={placeOrder} disabled={placing} className="btn-dark w-full rounded-2xl py-4 text-base shadow-lg">
              {placing ? t('Sending to kitchen…') : editing ? `Save changes · ${money(tt.total, currency)}` : `${t('Place order')} · ${money(tt.total, currency)}`}
            </button>
          )}
        </div>
      )}

      {paySheet && <PayOnline amount={unpaidTotal} currency={currency} modes={config?.payments || {}} target={{ tableToken: token }} onClose={() => setPaySheet(false)} />}
      {toast && <div role="status" className="fixed inset-x-0 bottom-24 z-30 mx-auto w-fit max-w-[90%] rounded-xl bg-ink-900 px-4 py-3 text-sm font-semibold text-white shadow-lg">{toast}</div>}
    </main>
  );
}
