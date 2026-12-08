'use client';
// Guest menu: search, category tabs that follow the scroll, dish cards.
// Dishes with sizes / add-ons open a choice sheet; simple dishes use - / + directly.
import { useEffect, useRef, useState } from 'react';
import DishImage from '@/components/DishImage';
import OptionSheet from './OptionSheet';
import { lineKey } from './useCart';
import { money } from '@/lib/format';

export default function MenuBrowser({ menu, cart, currency, lang, stickyTop = 0 }) {
  const { t, name, desc, ur } = lang;
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState(menu[0]?.id);
  const [choosing, setChoosing] = useState(null);
  const sectionRefs = useRef({});

  const q = search.trim().toLowerCase();
  const shown = q
    ? menu.map((c) => ({ ...c, items: c.items.filter((i) => `${i.name} ${i.nameUr} ${i.description}`.toLowerCase().includes(q)) })).filter((c) => c.items.length)
    : menu;

  useEffect(() => {
    if (q) return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActiveCat(Number(visible.target.dataset.cat));
    }, { rootMargin: '-140px 0px -60% 0px' });
    Object.values(sectionRefs.current).forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [menu, q]);

  const scrollTo = (id) => {
    setActiveCat(id);
    sectionRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div dir={ur ? 'rtl' : 'ltr'}>
      <div className="sticky z-10 border-b border-stone-100 bg-white/95 backdrop-blur" style={{ top: stickyTop }}>
        <div className="px-4 pt-3">
          <input className="input" placeholder={t('Search the menu…')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('Search the menu…')} />
        </div>
        {!q && (
          <nav className="flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
            {menu.map((c) => (
              <button key={c.id} onClick={() => scrollTo(c.id)}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold ${activeCat === c.id ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-700'}`}>
                {name(c)}
              </button>
            ))}
          </nav>
        )}
      </div>

      {shown.length === 0 && <p className="p-8 text-center text-stone-500">No dishes match “{search}”.</p>}
      {shown.map((c) => (
        <section key={c.id} data-cat={c.id} ref={(el) => { sectionRefs.current[c.id] = el; }} className="scroll-mt-32 px-4 pt-5">
          <h2 className="mb-3 text-lg font-extrabold">{name(c)}</h2>
          <div className="space-y-3">
            {c.items.map((item) => {
              const hasOptions = item.optionGroups?.length > 0;
              const qty = cart.qtyOfItem(item.id);
              const max = item.left ?? 50;
              const soldOut = item.soldOut && qty === 0;
              const simpleKey = lineKey(item.id);
              const fromPrice = hasOptions ? item.price + Math.min(0, ...item.optionGroups.filter((g) => g.required).map((g) => Math.min(...g.options.map((o) => o.priceDelta)))) : item.price;
              return (
                <article key={item.id} className={`flex gap-3 rounded-2xl border border-stone-100 p-3 ${soldOut ? 'opacity-60' : ''}`}>
                  <div className="relative flex-none">
                    <DishImage src={item.imageUrl} alt={item.name} className="h-24 w-24 rounded-xl" />
                    {soldOut && <span className="absolute inset-x-1 bottom-1 rounded-md bg-ink-900/85 py-0.5 text-center text-[11px] font-bold text-white">{t('Sold out')}</span>}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <h3 className="font-bold leading-tight">{name(item)}</h3>
                    <p className="mt-0.5 line-clamp-2 text-xs text-stone-500">{desc(item)}</p>
                    {item.left != null && item.left > 0 && item.left <= 5 && <p className="mt-1 text-[11px] font-bold text-red-600">{t('Only {n} left', { n: item.left })}</p>}
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <span className="font-bold text-brand-700">{money(fromPrice, currency)}{hasOptions && <span className="text-xs font-normal text-stone-400"> +</span>}</span>
                      {soldOut ? null : hasOptions ? (
                        <button onClick={() => setChoosing(item)} className="btn-primary relative px-4 py-1.5">
                          {t('Add')}
                          {qty > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-ink-900 px-1.5 text-[11px]">{qty}</span>}
                        </button>
                      ) : qty === 0 ? (
                        <button onClick={() => cart.add(item.id)} className="btn-primary px-4 py-1.5">{t('Add')}</button>
                      ) : (
                        <div className="flex items-center gap-3 rounded-xl bg-brand-50 px-2 py-1" dir="ltr">
                          <button aria-label="Remove one" onClick={() => cart.setQty(simpleKey, qty - 1)} className="h-7 w-7 rounded-lg bg-white text-lg font-bold shadow-sm">−</button>
                          <span className="w-4 text-center font-bold">{qty}</span>
                          <button aria-label="Add one" disabled={qty >= max} onClick={() => cart.add(item.id)} className="h-7 w-7 rounded-lg bg-white text-lg font-bold shadow-sm disabled:opacity-40">+</button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {choosing && (
        <OptionSheet item={choosing} currency={currency} lang={lang} onClose={() => setChoosing(null)}
          onAdd={(optionIds, qty) => { cart.add(choosing.id, optionIds, qty); setChoosing(null); }} />
      )}
    </div>
  );
}
