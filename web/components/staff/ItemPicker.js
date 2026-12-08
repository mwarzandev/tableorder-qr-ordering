'use client';
// Fast dish picker for staff (POS and order edit). Dishes with sizes / add-ons ask for the choice.
import { useState } from 'react';
import { money, optionText } from '@/lib/format';
import OptionSheet from '@/components/guest/OptionSheet';
import { lineKey } from '@/components/guest/useCart';

export const plainLang = { t: (k) => k, name: (o) => o?.name, desc: (o) => o?.description, ur: false };

// lines: { [key]: { menuItemId, optionIds, qty, note } }
export default function ItemPicker({ menu, lines, setLines, currency, extraAllowed = {} }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');
  const [choosing, setChoosing] = useState(null);
  const items = menu.flatMap((c) => c.items.map((i) => ({ ...i, categoryId: c.id })));
  const q = search.trim().toLowerCase();
  const shown = items.filter((i) => (cat === 'all' || i.categoryId === cat) && (!q || i.name.toLowerCase().includes(q)));
  const byId = new Map(items.map((i) => [i.id, i]));

  const qtyOf = (id) => Object.values(lines).filter((l) => l.menuItemId === id).reduce((s, l) => s + l.qty, 0);
  const maxFor = (i) => (i.left == null ? 50 : i.left + (extraAllowed[i.id] || 0));
  const add = (menuItemId, optionIds = [], qty = 1) => setLines((prev) => {
    const key = lineKey(menuItemId, optionIds);
    return { ...prev, [key]: { menuItemId, optionIds, note: prev[key]?.note || '', qty: (prev[key]?.qty || 0) + qty } };
  });
  const setQty = (key, qty) => setLines((prev) => {
    const next = { ...prev };
    if (qty <= 0) delete next[key];
    else next[key] = { ...prev[key], qty };
    return next;
  });

  const selected = Object.entries(lines).map(([key, l]) => {
    const item = byId.get(l.menuItemId);
    if (!item) return null;
    const all = (item.optionGroups || []).flatMap((g) => g.options);
    const opts = (l.optionIds || []).map((id) => all.find((o) => o.id === id)).filter(Boolean);
    return { ...l, key, item, opts, unit: item.price + opts.reduce((s, o) => s + o.priceDelta, 0) };
  }).filter(Boolean);
  const subtotal = selected.reduce((s, l) => s + l.qty * l.unit, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-xs" placeholder="Search dish…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search dish" />
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setCat('all')} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${cat === 'all' ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>All</button>
            {menu.map((c) => (
              <button type="button" key={c.id} onClick={() => setCat(c.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${cat === c.id ? 'bg-ink-900 text-white' : 'bg-stone-100'}`}>{c.name}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((i) => {
            const qty = qtyOf(i.id);
            const off = !i.available || maxFor(i) <= qty;
            const hasOptions = i.optionGroups?.length > 0;
            return (
              <button type="button" key={i.id} disabled={off} onClick={() => (hasOptions ? setChoosing(i) : add(i.id))}
                className={`relative rounded-xl border p-3 text-left transition ${qty ? 'border-brand-500 bg-brand-50' : 'border-stone-200 bg-white hover:border-stone-400'} disabled:cursor-not-allowed disabled:opacity-50`}>
                <span className="block text-sm font-semibold leading-tight">{i.name}</span>
                <span className="mt-1 block text-xs text-stone-500">{money(i.price, currency)}{hasOptions && ' · options'}</span>
                {!i.available ? <span className="mt-1 block text-[11px] font-bold text-red-600">Off menu</span>
                  : i.left != null && <span className={`mt-1 block text-[11px] font-bold ${i.left <= 5 ? 'text-red-600' : 'text-stone-400'}`}>{i.left === 0 ? 'Sold out' : `${i.left} left`}</span>}
                {qty > 0 && <span className="absolute right-2 top-2 rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{qty}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card h-fit p-4">
        <h3 className="font-bold">Ticket</h3>
        {selected.length === 0 && <p className="mt-3 text-sm text-stone-500">Tap dishes to add them.</p>}
        <ul className="mt-2 divide-y divide-stone-100">
          {selected.map((l) => (
            <li key={l.key} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{l.item.name}{l.opts.length > 0 && <span className="block text-xs font-normal text-brand-700">{optionText(l.opts)}</span>}</span>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label={`Remove one ${l.item.name}`} onClick={() => setQty(l.key, l.qty - 1)} className="h-7 w-7 rounded-lg bg-stone-100 font-bold">−</button>
                  <span className="w-4 text-center text-sm font-bold">{l.qty}</span>
                  <button type="button" aria-label={`Add one ${l.item.name}`} disabled={qtyOf(l.menuItemId) >= maxFor(l.item)} onClick={() => setQty(l.key, l.qty + 1)} className="h-7 w-7 rounded-lg bg-stone-100 font-bold disabled:opacity-40">+</button>
                </div>
              </div>
              <input className="input mt-1.5 py-1 text-xs" placeholder="Note" value={l.note || ''} maxLength={200}
                onChange={(e) => setLines((p) => ({ ...p, [l.key]: { ...p[l.key], note: e.target.value } }))} />
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between border-t border-stone-100 pt-3 font-bold"><span>Subtotal</span><span>{money(subtotal, currency)}</span></div>
      </div>

      {choosing && <OptionSheet item={choosing} currency={currency} lang={plainLang} onClose={() => setChoosing(null)} onAdd={(ids, qty) => { add(choosing.id, ids, qty); setChoosing(null); }} />}
    </div>
  );
}

export const linesToPayload = (lines) => Object.values(lines).map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, note: l.note || '', optionIds: l.optionIds || [] }));
export const orderToLines = (order) => Object.fromEntries(order.items.filter((i) => i.menuItemId).map((i) => {
  const optionIds = (i.options || []).map((o) => o.id);
  return [lineKey(i.menuItemId, optionIds), { menuItemId: i.menuItemId, optionIds, qty: i.qty, note: i.note || '' }];
}));
