'use client';
// Online ordering without a table: takeaway or home delivery, cash or online payment
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { payOnline } from '@/lib/pay';
import { money } from '@/lib/format';
import { useSocket } from '@/lib/socket';
import { useLang, LangToggle } from '@/lib/i18n';
import MenuBrowser from '@/components/guest/MenuBrowser';
import CartPanel, { BillLines } from '@/components/guest/CartPanel';
import { useCart, usePromo, totals } from '@/components/guest/useCart';

const PAY_OPTIONS = [
  { key: 'CASH', label: 'Cash', sub: 'Pay when you get your food' },
  { key: 'JAZZCASH:WALLET', label: 'JazzCash', sub: 'Wallet' },
  { key: 'EASYPAISA:WALLET', label: 'Easypaisa', sub: 'Wallet' },
  { key: 'JAZZCASH:CARD', label: 'Card', sub: 'Debit / credit' },
];

function loadCustomer() {
  try { return JSON.parse(localStorage.getItem('customer')) || {}; } catch { return {}; }
}

export default function OnlineOrder() {
  const router = useRouter();
  const lang = useLang();
  const { t, ur } = lang;
  const [config, setConfig] = useState(null);
  const [menu, setMenu] = useState([]);
  const [view, setView] = useState('menu'); // menu | checkout
  const [type, setType] = useState('TAKEAWAY');
  const [customer, setCustomer] = useState({ customerName: '', customerPhone: '', address: '', deliveryAreaId: '' });
  const [pay, setPay] = useState('CASH');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [placing, setPlacing] = useState(false);

  const cart = useCart('cart:online', menu);
  const promo = usePromo(cart.subtotal);
  const s = config?.settings;
  const currency = s?.currency || 'Rs';

  const loadMenu = useCallback(() => api('/public/menu', { auth: false }).then(setMenu).catch(() => {}), []);
  useEffect(() => {
    Promise.all([api('/public/config', { auth: false }), api('/public/menu', { auth: false })])
      .then(([c, m]) => {
        setConfig(c);
        setMenu(m);
        if (!c.settings.takeawayEnabled && c.settings.deliveryEnabled) setType('DELIVERY');
      })
      .catch((e) => setError(e.message));
    setCustomer((c) => ({ ...c, ...loadCustomer() }));
  }, []);
  useSocket({ 'menu:changed': loadMenu });

  if (!config) return <main className="flex min-h-screen items-center justify-center text-stone-500">{error || 'Loading menu…'}</main>;
  if (!s.takeawayEnabled && !s.deliveryEnabled) {
    return <main className="flex min-h-screen items-center justify-center p-8 text-center"><p className="text-lg font-bold">Online ordering is closed right now.</p></main>;
  }

  const areas = config.deliveryAreas || [];
  const area = areas.find((a) => String(a.id) === String(customer.deliveryAreaId));
  const deliveryFee = type === 'DELIVERY' ? (areas.length ? area?.fee || 0 : s.deliveryFee) : 0;
  const minOrder = type === 'DELIVERY' ? (areas.length ? area?.minOrder || 0 : s.minDeliveryOrder) : 0;
  const tt = totals({ subtotal: cart.subtotal, discount: promo.discount, taxPercent: s.taxPercent, deliveryFee });
  const belowMin = type === 'DELIVERY' && cart.subtotal < minOrder;
  const closed = !config.openState?.open;

  async function placeOrder(e) {
    e.preventDefault();
    setError('');
    setPlacing(true);
    const [provider, method] = pay.split(':');
    try {
      const order = await api('/public/orders', {
        method: 'POST', auth: false,
        body: { type, ...customer, deliveryAreaId: customer.deliveryAreaId ? Number(customer.deliveryAreaId) : undefined, note, promoCode: promo.applied?.code, payOnline: pay !== 'CASH', items: cart.payload },
      });
      try { localStorage.setItem('customer', JSON.stringify(customer)); } catch { /* ignore */ }
      cart.clear();
      promo.remove();
      if (pay === 'CASH') {
        router.push(`/track/${order.trackToken}`);
      } else {
        // The track page lets them retry or switch to cash if the payment fails
        try {
          await payOnline({ provider, method, trackToken: order.trackToken });
        } catch {
          router.push(`/track/${order.trackToken}`);
        }
      }
    } catch (err) {
      setError(err.message);
      setPlacing(false);
      loadMenu();
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-lg bg-white pb-28 shadow-sm">
      <header className="bg-ink-900 px-5 pb-5 pt-6 text-white" dir={ur ? 'rtl' : 'ltr'}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <Link href="/" className="text-xs font-semibold uppercase tracking-widest text-brand-200">{t('Order online')}</Link>
            <h1 className="text-2xl font-extrabold">{ur && s.nameUr ? s.nameUr : s.name}</h1>
          </div>
          <LangToggle lang={lang.lang} setLang={lang.setLang} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm font-semibold">
          {s.takeawayEnabled && <button onClick={() => setType('TAKEAWAY')} className={`rounded-xl py-2.5 ${type === 'TAKEAWAY' ? 'bg-white text-ink-900' : 'bg-white/10'}`}>🥡 {t('Takeaway')}</button>}
          {s.deliveryEnabled && <button onClick={() => setType('DELIVERY')} className={`rounded-xl py-2.5 ${type === 'DELIVERY' ? 'bg-white text-ink-900' : 'bg-white/10'}`}>🛵 {t('Delivery')}</button>}
        </div>
        {type === 'DELIVERY' && (
          <p className="mt-2 text-xs text-stone-300">
            {areas.length ? `We deliver to ${areas.map((a) => a.name).join(', ')}` : `Delivery fee ${money(s.deliveryFee, currency)}${s.minDeliveryOrder > 0 ? ` · minimum order ${money(s.minDeliveryOrder, currency)}` : ''}`}
          </p>
        )}
      </header>
      {closed && (
        <div className="bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">
          {config.openState.reason === 'paused' ? '⏸ We are not taking online orders right now. Please check back soon.' : `🕒 We are closed right now${config.openState.opensAt ? `. Opens at ${config.openState.opensAt}` : ''}. You can still browse the menu.`}
        </div>
      )}

      {view === 'menu' && <MenuBrowser menu={menu} cart={cart} currency={currency} lang={lang} />}

      {view === 'checkout' && (
        <form id="checkout" onSubmit={placeOrder} className="p-4">
          <button type="button" onClick={() => setView('menu')} className="text-sm font-semibold text-brand-600">← Back to menu</button>
          <h2 className="mt-3 text-xl font-extrabold">Checkout</h2>
          <CartPanel cart={cart} promo={promo} currency={currency} maxFor={(i) => i.left ?? 50} lang={lang} />

          {cart.lines.length > 0 && (
            <>
              <h3 className="mt-6 font-bold">{type === 'DELIVERY' ? 'Delivery details' : 'Your details'}</h3>
              <div className="mt-3 space-y-3">
                <div>
                  <label className="label" htmlFor="cn">Name</label>
                  <input id="cn" className="input" required maxLength={80} value={customer.customerName} onChange={(e) => setCustomer({ ...customer, customerName: e.target.value })} autoComplete="name" />
                </div>
                <div>
                  <label className="label" htmlFor="cp">Phone</label>
                  <input id="cp" className="input" required inputMode="tel" pattern="[0-9+\-\s]{10,15}" placeholder="03xx xxxxxxx" value={customer.customerPhone} onChange={(e) => setCustomer({ ...customer, customerPhone: e.target.value })} autoComplete="tel" />
                </div>
                {type === 'DELIVERY' && areas.length > 0 && (
                  <div>
                    <label className="label" htmlFor="da">Area</label>
                    <select id="da" className="input" required value={customer.deliveryAreaId} onChange={(e) => setCustomer({ ...customer, deliveryAreaId: e.target.value })}>
                      <option value="">Choose your area…</option>
                      {areas.map((a) => <option key={a.id} value={a.id}>{a.name} · fee {money(a.fee, currency)} · min {money(a.minOrder, currency)}</option>)}
                    </select>
                  </div>
                )}
                {type === 'DELIVERY' && (
                  <div>
                    <label className="label" htmlFor="ca">Full address</label>
                    <textarea id="ca" className="input" required minLength={8} rows={2} maxLength={300} placeholder="House, street, area" value={customer.address} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} autoComplete="street-address" />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="on">Note (optional)</label>
                  <input id="on" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'DELIVERY' ? 'e.g. Call when outside' : 'e.g. Pickup at 8 pm'} />
                </div>
              </div>

              <h3 className="mt-6 font-bold">Payment</h3>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {PAY_OPTIONS.map((p) => (
                  <label key={p.key} className={`cursor-pointer rounded-xl border p-3 text-sm ${pay === p.key ? 'border-brand-500 bg-brand-50' : 'border-stone-200'}`}>
                    <input type="radio" name="pay" value={p.key} checked={pay === p.key} onChange={() => setPay(p.key)} className="sr-only" />
                    <span className="block font-bold">{p.label}</span>
                    <span className="block text-xs text-stone-500">{p.key === 'CASH' ? (type === 'DELIVERY' ? 'Cash on delivery' : 'Pay at pickup') : p.sub}</span>
                  </label>
                ))}
              </div>
              {pay !== 'CASH' && config.payments[pay.split(':')[0]] === 'DEMO' && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Demo mode: no real money is charged.</p>
              )}

              <div className="mt-6"><BillLines t={tt} currency={currency} taxPercent={s.taxPercent} promoCode={promo.applied?.code} lang={lang} /></div>
              {belowMin && area !== undefined && <p className="mt-2 text-sm font-semibold text-red-600">Add {money(minOrder - cart.subtotal, currency)} more for delivery{area ? ` to ${area.name}` : ''}.</p>}
              {!areas.length && belowMin && <p className="mt-2 text-sm font-semibold text-red-600">Add {money(minOrder - cart.subtotal, currency)} more for delivery.</p>}
              {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            </>
          )}
        </form>
      )}

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg p-4">
          {view === 'menu' ? (
            <button key="go-checkout" type="button" onClick={() => setView('checkout')} className="btn-primary w-full justify-between rounded-2xl px-5 py-4 text-base shadow-lg">
              <span className="rounded-lg bg-white/20 px-2 py-0.5 text-sm">{cart.count}</span>
              <span>{t('Checkout')}</span>
              <span>{money(cart.subtotal, currency)}</span>
            </button>
          ) : (
            <button key="place-order" type="submit" form="checkout" disabled={placing || belowMin || closed} className="btn-dark w-full rounded-2xl py-4 text-base shadow-lg">
              {closed ? 'Ordering is closed' : placing ? 'Placing order…' : pay === 'CASH' ? `${t('Place order')} · ${money(tt.total, currency)}` : `Pay ${money(tt.total, currency)}`}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
