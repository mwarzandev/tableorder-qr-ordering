'use client';
// Cart list with chosen sizes / add-ons, per-line notes, promo code and the bill breakdown
import { money, optionText } from '@/lib/format';

const plain = { t: (k) => k, ur: false };

export function BillLines({ t: tot, currency, taxPercent, promoCode, lang = plain }) {
  const { t } = lang;
  return (
    <div className="space-y-1 rounded-2xl bg-stone-50 p-4 text-sm">
      <div className="flex justify-between"><span>{t('Subtotal')}</span><span>{money(tot.subtotal, currency)}</span></div>
      {tot.discount > 0 && <div className="flex justify-between text-emerald-700"><span>{t('Discount')}{promoCode && promoCode !== 'MANUAL' ? ` (${promoCode})` : ''}</span><span>− {money(tot.discount, currency)}</span></div>}
      {tot.pointsUsed > 0 && <div className="flex justify-between text-emerald-700"><span>Points</span><span>− {money(tot.pointsUsed, currency)}</span></div>}
      {tot.tax > 0 && <div className="flex justify-between text-stone-500"><span>{t('Tax')}{taxPercent ? ` (${taxPercent}%)` : ''}</span><span>{money(tot.tax, currency)}</span></div>}
      {tot.deliveryFee > 0 && <div className="flex justify-between text-stone-500"><span>{t('Delivery fee')}</span><span>{money(tot.deliveryFee, currency)}</span></div>}
      <div className="flex justify-between pt-1 text-base font-extrabold"><span>{t('Total')}</span><span>{money(tot.total, currency)}</span></div>
    </div>
  );
}

export default function CartPanel({ cart, promo, currency, showPromo = true, maxFor = () => 50, lang = plain }) {
  const { t, ur } = lang;
  const name = (o) => (ur && o.nameUr ? o.nameUr : o.name);
  if (cart.lines.length === 0) return <p className="mt-6 text-center text-stone-500">Your cart is empty.</p>;
  return (
    <>
      <div className="mt-4 divide-y divide-stone-100">
        {cart.lines.map((l) => (
          <div key={l.key} className="py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{name(l.item)}</p>
                {l.options.length > 0 && <p className="text-xs text-brand-700">{optionText(l.options, ur)}</p>}
                <p className="text-sm text-stone-500">{money(l.unitPrice, currency)} × {l.qty}</p>
              </div>
              <div className="flex items-center gap-3" dir="ltr">
                <button aria-label={`Remove one ${l.item.name}`} onClick={() => cart.setQty(l.key, l.qty - 1)} className="h-8 w-8 rounded-lg bg-stone-100 font-bold">−</button>
                <span className="w-4 text-center font-bold">{l.qty}</span>
                <button aria-label={`Add one ${l.item.name}`} disabled={cart.qtyOfItem(l.menuItemId) >= maxFor(l.item)} onClick={() => cart.setQty(l.key, l.qty + 1)} className="h-8 w-8 rounded-lg bg-stone-100 font-bold disabled:opacity-40">+</button>
              </div>
            </div>
            <input className="input mt-2 py-1.5 text-xs" placeholder={t('Note for kitchen (e.g. no onion)')} value={l.note || ''} onChange={(e) => cart.setNote(l.key, e.target.value)} maxLength={200} />
          </div>
        ))}
      </div>

      {showPromo && promo && (
        <div className="mt-4">
          {promo.applied ? (
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2.5 text-sm">
              <span className="font-semibold text-emerald-800">🎉 {promo.applied.code}: − {money(promo.applied.discount, currency)}</span>
              <button onClick={promo.remove} className="text-xs font-semibold text-emerald-800 underline">Remove</button>
            </div>
          ) : (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); promo.apply(); }}>
              <input className="input uppercase" placeholder={t('Promo code')} value={promo.code} onChange={(e) => promo.setCode(e.target.value)} aria-label="Promo code" dir="ltr" />
              <button className="btn-dark whitespace-nowrap" disabled={!promo.code.trim()}>{t('Apply')}</button>
            </form>
          )}
          {promo.error && <p className="mt-1.5 text-xs font-medium text-red-600">{promo.error}</p>}
        </div>
      )}
    </>
  );
}
