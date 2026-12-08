'use client';
// Cart saved in the browser. Each line is a dish + its chosen sizes / add-ons.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

export const lineKey = (menuItemId, optionIds = []) => `${menuItemId}:${[...optionIds].sort((a, b) => a - b).join(',')}`;

function load(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key)) || {};
    // Old carts were { menuItemId: { qty, note } }
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => (k.includes(':') ? [k, v] : [lineKey(Number(k)), { ...v, menuItemId: Number(k), optionIds: [] }])));
  } catch { return {}; }
}

export function useCart(storageKey, menu) {
  const [cart, setCart] = useState({}); // { key: { menuItemId, optionIds, qty, note } }
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { setCart(load(storageKey)); setLoaded(true); }, [storageKey]);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(storageKey, JSON.stringify(cart)); } catch { /* ignore */ }
  }, [cart, storageKey, loaded]);

  const itemsById = useMemo(() => new Map(menu.flatMap((c) => c.items).map((i) => [i.id, i])), [menu]);

  const lines = Object.entries(cart).map(([key, line]) => {
    const item = itemsById.get(line.menuItemId);
    if (!item || line.qty <= 0) return null;
    const all = (item.optionGroups || []).flatMap((g) => g.options.map((o) => ({ ...o, group: g.name })));
    const options = (line.optionIds || []).map((id) => all.find((o) => o.id === id)).filter(Boolean);
    if (options.length !== (line.optionIds || []).length) return null; // a choice was removed from the menu
    return { ...line, key, item, options, unitPrice: item.price + options.reduce((s, o) => s + o.priceDelta, 0) };
  }).filter(Boolean);

  const count = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const qtyOfItem = (menuItemId) => lines.filter((l) => l.menuItemId === menuItemId).reduce((s, l) => s + l.qty, 0);

  const add = useCallback((menuItemId, optionIds = [], qty = 1) => setCart((c) => {
    const key = lineKey(menuItemId, optionIds);
    return { ...c, [key]: { menuItemId, optionIds, note: c[key]?.note || '', qty: (c[key]?.qty || 0) + qty } };
  }), []);
  const setQty = useCallback((key, qty) => setCart((c) => {
    const next = { ...c };
    if (qty <= 0) delete next[key];
    else next[key] = { ...c[key], qty };
    return next;
  }), []);
  const setNote = useCallback((key, note) => setCart((c) => ({ ...c, [key]: { ...c[key], note } })), []);
  const replace = useCallback((items) => setCart(Object.fromEntries(items.filter((i) => i.menuItemId).map((i) => {
    const optionIds = (i.options || []).map((o) => o.id);
    return [lineKey(i.menuItemId, optionIds), { menuItemId: i.menuItemId, optionIds, qty: i.qty, note: i.note || '' }];
  }))), []);
  const clear = useCallback(() => setCart({}), []);
  const payload = lines.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, note: l.note || '', optionIds: l.optionIds || [] }));

  return { cart, lines, count, subtotal, qtyOfItem, add, setQty, setNote, replace, clear, payload };
}

// Promo code preview. The server recalculates when the order is placed.
export function usePromo(subtotal) {
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState(null);
  const [error, setError] = useState('');

  const apply = useCallback(async (raw = code) => {
    setError('');
    if (!raw.trim()) { setApplied(null); return; }
    try {
      setApplied(await api('/public/promo/check', { method: 'POST', auth: false, body: { code: raw.trim(), subtotal } }));
    } catch (e) {
      setApplied(null);
      setError(e.message);
    }
  }, [code, subtotal]);

  useEffect(() => {
    if (applied) apply(applied.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal]);

  const remove = () => { setApplied(null); setCode(''); setError(''); };
  return { code, setCode, applied, error, apply, remove, discount: applied?.discount || 0 };
}

export function totals({ subtotal, discount = 0, pointsUsed = 0, taxPercent = 0, deliveryFee = 0 }) {
  const d = Math.min(discount, subtotal);
  const p = Math.min(pointsUsed, subtotal - d);
  const tax = Math.round(((subtotal - d - p) * taxPercent) / 100);
  return { subtotal, discount: d, pointsUsed: p, tax, deliveryFee, total: subtotal - d - p + tax + deliveryFee };
}
