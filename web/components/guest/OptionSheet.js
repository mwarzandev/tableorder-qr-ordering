'use client';
// Bottom sheet to choose size / add-ons before adding a dish to the cart
import { useState } from 'react';
import { money } from '@/lib/format';
import DishImage from '@/components/DishImage';

export default function OptionSheet({ item, currency, lang, onAdd, onClose }) {
  const { t, name, desc, ur } = lang;
  const [picked, setPicked] = useState(() => Object.fromEntries(item.optionGroups.map((g) => [g.id, g.required && !g.multi && g.options[0] ? [g.options[0].id] : []])));
  const [qty, setQty] = useState(1);

  const toggle = (g, o) => setPicked((p) => {
    const cur = p[g.id] || [];
    if (g.multi) return { ...p, [g.id]: cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id] };
    return { ...p, [g.id]: cur.includes(o.id) && !g.required ? [] : [o.id] };
  });
  const optionIds = Object.values(picked).flat();
  const all = item.optionGroups.flatMap((g) => g.options);
  const unit = item.price + optionIds.reduce((s, id) => s + (all.find((o) => o.id === id)?.priceDelta || 0), 0);
  const missing = item.optionGroups.filter((g) => g.required && !(picked[g.id] || []).length);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()} dir={ur ? 'rtl' : 'ltr'}>
        <DishImage src={item.imageUrl} alt={item.name} className="h-40 w-full" />
        <div className="p-5">
          <h2 className="text-xl font-extrabold">{name(item)}</h2>
          <p className="mt-1 text-sm text-stone-500">{desc(item)}</p>
          {item.optionGroups.map((g) => (
            <fieldset key={g.id} className="mt-5">
              <legend className="flex w-full items-center justify-between">
                <span className="font-bold">{name(g)}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${g.required ? 'bg-brand-100 text-brand-700' : 'bg-stone-100 text-stone-500'}`}>{g.required ? t('required') : t('optional')}</span>
              </legend>
              <div className="mt-2 space-y-2">
                {g.options.map((o) => {
                  const on = (picked[g.id] || []).includes(o.id);
                  return (
                    <label key={o.id} className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 ${on ? 'border-brand-500 bg-brand-50' : 'border-stone-200'}`}>
                      <span className="flex items-center gap-3">
                        <input type={g.multi ? 'checkbox' : 'radio'} name={`g${g.id}`} checked={on} onChange={() => toggle(g, o)} className="h-4 w-4 accent-brand-600" />
                        <span className="font-semibold">{name(o)}</span>
                      </span>
                      <span className="text-sm text-stone-500">{o.priceDelta ? `+ ${money(o.priceDelta, currency)}` : ''}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="sticky bottom-0 flex items-center gap-3 border-t border-stone-100 bg-white p-4">
          <div className="flex items-center gap-3 rounded-xl bg-stone-100 px-2 py-1.5">
            <button aria-label="Less" onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-8 w-8 rounded-lg bg-white text-lg font-bold">−</button>
            <span className="w-4 text-center font-bold">{qty}</span>
            <button aria-label="More" disabled={item.left != null && qty >= item.left} onClick={() => setQty((q) => q + 1)} className="h-8 w-8 rounded-lg bg-white text-lg font-bold disabled:opacity-40">+</button>
          </div>
          <button disabled={missing.length > 0} onClick={() => onAdd(optionIds, qty)} className="btn-primary flex-1 py-3 text-base">
            {missing.length ? `${t('Choose')} ${name(missing[0])}` : `${t('Add to cart')} · ${money(unit * qty, currency)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
