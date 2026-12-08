'use client';
// One order as the guest sees it: live progress, items, bill, rating, and what they can still do
import { useState } from 'react';
import { money, clock, statusLabel, flowFor, STATUS, PAY_METHOD, TYPE, optionText } from '@/lib/format';
import { BillLines } from './CartPanel';

const plain = { t: (k) => k, ur: false, name: (o) => o?.name };

function Rating({ order, onRate, reviewUrl, lang }) {
  const { t } = lang;
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  if (order.rating) {
    return (
      <div className="mt-3 rounded-xl bg-stone-50 p-3 text-sm">
        <p className="font-semibold">{'★'.repeat(order.rating)}{'☆'.repeat(5 - order.rating)} · {t('Thank you for your feedback!')}</p>
        {order.rating >= 4 && reviewUrl && (
          <a href={reviewUrl} target="_blank" rel="noopener noreferrer" className="btn-primary mt-2 w-full">⭐ {t('Review us on Google')}</a>
        )}
      </div>
    );
  }
  return (
    <div className="mt-3 rounded-xl bg-brand-50 p-3">
      <p className="text-sm font-bold">{t('How was your food?')}</p>
      <div className="mt-1 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} stars`} onClick={() => setStars(n)}
            className={`text-3xl leading-none ${n <= stars ? 'text-amber-500' : 'text-stone-300'}`}>★</button>
        ))}
      </div>
      {stars > 0 && stars <= 3 && (
        <textarea className="input mt-2 text-sm" rows={2} maxLength={500} placeholder={t('Tell us what went wrong (optional)')} value={comment} onChange={(e) => setComment(e.target.value)} />
      )}
      {stars > 0 && (
        <button disabled={busy} onClick={async () => { setBusy(true); await onRate(stars, comment); setBusy(false); }} className="btn-dark mt-2 w-full">{t('Send')}</button>
      )}
    </div>
  );
}

export default function OrderCard({ order: o, currency, taxPercent, onEdit, onCancel, onPay, onPayCash, onRate, reviewUrl, busy, lang = plain }) {
  const { t, ur } = lang;
  const flow = flowFor(o.type);
  const step = flow.indexOf(o.status);
  const canChange = ['PENDING', 'AWAITING_PAYMENT'].includes(o.status) && o.paymentStatus === 'UNPAID';
  const itemName = (i) => (ur && i.nameUr) || i.name;

  return (
    <div className="rounded-2xl border border-stone-100 p-4" dir={ur ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between">
        <span className="font-bold">#{o.id} {o.type !== 'DINE_IN' && <span className="ml-1 text-xs font-semibold text-stone-500">{TYPE[o.type].icon} {t(TYPE[o.type].label)}</span>}</span>
        <span className="text-xs text-stone-500">{clock(o.createdAt)}</span>
      </div>
      <p className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-bold ${STATUS[o.status].color}`}>{statusLabel(o, true)}</p>
      {o.editedAt && o.status !== 'CANCELLED' && <span className="mx-2 text-xs text-stone-400">edited</span>}
      {!['CANCELLED', 'AWAITING_PAYMENT'].includes(o.status) && (
        <div className="mt-3 flex gap-1.5" aria-label={`Step ${step + 1} of ${flow.length}`}>
          {flow.map((s, i) => <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-brand-500' : 'bg-stone-200'}`} />)}
        </div>
      )}
      <ul className="mt-3 space-y-1 text-sm text-stone-600">
        {o.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span>{i.qty} × {itemName(i)}{i.options?.length > 0 && <span className="text-xs text-stone-500"> ({optionText(i.options, ur)})</span>}{i.note && <span className="text-brand-700"> ({i.note})</span>}</span>
            <span dir="ltr">{money(i.qty * i.price, currency)}</span>
          </li>
        ))}
      </ul>
      {o.type === 'DELIVERY' && <p className="mt-2 text-xs text-stone-500">📍 {o.deliveryArea && `${o.deliveryArea}: `}{o.address}</p>}
      <div className="mt-3"><BillLines t={o} currency={currency} taxPercent={taxPercent} promoCode={o.promoCode} lang={lang} /></div>
      <p className="mt-2 text-sm font-bold">
        {o.paymentStatus === 'PAID' ? `✅ Paid${o.paymentMethod ? ` · ${PAY_METHOD[o.paymentMethod] || o.paymentMethod}` : ''}` : o.status === 'CANCELLED' ? '' : 'Not paid yet'}
        {o.pointsEarned > 0 && <span className="ml-2 font-semibold text-emerald-700">+{o.pointsEarned} points 🎉</span>}
      </p>

      {o.status !== 'CANCELLED' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.status === 'AWAITING_PAYMENT' && onPay && <button onClick={onPay} className="btn-primary flex-1">Pay {money(o.total, currency)} now</button>}
          {o.status === 'AWAITING_PAYMENT' && onPayCash && (
            <button onClick={onPayCash} disabled={busy} className="btn-ghost flex-1">Pay cash {o.type === 'DELIVERY' ? 'on delivery' : 'at pickup'}</button>
          )}
          {o.status !== 'AWAITING_PAYMENT' && o.paymentStatus === 'UNPAID' && onPay && <button onClick={onPay} className="btn-primary flex-1">{t('Pay online')}</button>}
          {canChange && onEdit && <button onClick={onEdit} disabled={busy} className="btn-ghost">{t('Edit order')}</button>}
          {canChange && onCancel && <button onClick={onCancel} disabled={busy} className="btn-danger">{t('Cancel')}</button>}
        </div>
      )}
      {canChange && onEdit && <p className="mt-2 text-xs text-stone-400">You can change or cancel until the kitchen starts cooking.</p>}
      {o.status === 'SERVED' && onRate && <Rating order={o} onRate={onRate} reviewUrl={reviewUrl} lang={lang} />}
    </div>
  );
}
