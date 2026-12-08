'use client';
// Owner manages categories and dishes: add, edit price/photo, mark out of stock, delete
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useRequireAuth } from '@/lib/auth';
import { useAdmin } from '@/lib/admin-context';
import DishImage from '@/components/DishImage';

const emptyItem = { name: '', nameUr: '', description: '', descriptionUr: '', price: '', imageUrl: '', categoryId: '', available: true, recipe: [], groups: [] };
const newGroup = (kind) => (kind === 'size'
  ? { name: 'Size', nameUr: 'سائز', required: true, multi: false, options: [{ name: 'Half', nameUr: 'ہاف', priceDelta: '0', portionPct: '100', extras: [] }, { name: 'Full', nameUr: 'فل', priceDelta: '', portionPct: '200', extras: [] }] }
  : { name: 'Add-ons', nameUr: 'اضافی', required: false, multi: true, options: [{ name: '', nameUr: '', priceDelta: '', portionPct: '100', extras: [] }] });

export default function MenuAdmin() {
  useRequireAuth(['ADMIN']);
  const { settings } = useAdmin();
  const currency = settings?.currency || 'Rs';
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // item form state or null
  const [newCat, setNewCat] = useState('');
  const [error, setError] = useState('');
  const [ingredients, setIngredients] = useState([]);

  const load = useCallback(() => api('/menu/categories').then(setCategories).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); api('/inventory/ingredients').then(setIngredients).catch(() => {}); }, [load]);

  const openEditor = (item) => setEditing({
    ...item,
    nameUr: item.nameUr || '', descriptionUr: item.descriptionUr || '',
    recipe: (item.recipe || []).map((r) => ({ ingredientId: String(r.ingredientId), qty: String(r.qty) })),
    groups: (item.optionGroups || []).map((g) => ({
      name: g.name, nameUr: g.nameUr || '', required: g.required, multi: g.multi,
      options: g.options.map((o) => ({ name: o.name, nameUr: o.nameUr || '', priceDelta: String(o.priceDelta), portionPct: String(o.portionPct), available: o.available, extras: (o.recipe || []).map((x) => ({ ingredientId: String(x.ingredientId), qty: String(x.qty) })) })),
    })),
  });
  const setGroup = (gi, patch) => setEditing((ed) => ({ ...ed, groups: ed.groups.map((g, j) => (j === gi ? { ...g, ...patch } : g)) }));
  const setOpt = (gi, oi, patch) => setEditing((ed) => ({ ...ed, groups: ed.groups.map((g, j) => (j === gi ? { ...g, options: g.options.map((o, k) => (k === oi ? { ...o, ...patch } : o)) } : g)) }));

  const run = async (fn) => {
    setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); }
  };

  async function saveItem(e) {
    e.preventDefault();
    const { name, nameUr, description, descriptionUr, imageUrl, available } = editing;
    const body = { name, nameUr, description, descriptionUr, imageUrl, available, price: Number(editing.price), categoryId: Number(editing.categoryId) };
    const groups = editing.groups.map((g) => ({
      name: g.name, nameUr: g.nameUr, required: g.required, multi: g.multi,
      options: g.options.filter((o) => o.name.trim()).map((o) => ({
        name: o.name, nameUr: o.nameUr, priceDelta: Number(o.priceDelta) || 0, portionPct: Number(o.portionPct) || 100, available: o.available !== false,
        recipe: (o.extras || []).filter((x) => x.ingredientId && Number(x.qty) > 0).map((x) => ({ ingredientId: Number(x.ingredientId), qty: Number(x.qty) })),
      })),
    }));
    const recipe = editing.recipe.filter((r) => r.ingredientId && Number(r.qty) > 0).map((r) => ({ ingredientId: Number(r.ingredientId), qty: Number(r.qty) }));
    setError('');
    try {
      const saved = editing.id ? await api(`/menu/items/${editing.id}`, { method: 'PUT', body }) : await api('/menu/items', { method: 'POST', body });
      await api(`/inventory/recipes/${saved.id}`, { method: 'PUT', body: { items: recipe } });
      await api(`/menu/items/${saved.id}/options`, { method: 'PUT', body: { groups } });
      setEditing(null);
      load();
    } catch (err) { setError(err.message); }
  }

  const setRecipeRow = (i, patch) => setEditing((ed) => ({ ...ed, recipe: ed.recipe.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Menu</h1>
          <p className="text-sm text-stone-500">Changes show on the guest menu right away.</p>
        </div>
        <button className="btn-primary" disabled={!categories.length} onClick={() => openEditor({ ...emptyItem, categoryId: categories[0]?.id })}>+ Add dish</button>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <form className="mt-5 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (newCat.trim()) run(() => api('/menu/categories', { method: 'POST', body: { name: newCat.trim(), sort: categories.length } })).then(() => setNewCat('')); }}>
        <input className="input" placeholder="New category (e.g. Desserts)" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
        <button className="btn-dark whitespace-nowrap">Add category</button>
      </form>

      <div className="mt-6 space-y-6">
        {categories.map((c) => (
          <section key={c.id} className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-5 py-3">
              <h2 className="font-bold">{c.name} <span className="text-sm font-normal text-stone-400">({c.items.length})</span></h2>
              <div className="flex gap-2">
                <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { const name = window.prompt('Category name', c.name); if (name) run(() => api(`/menu/categories/${c.id}`, { method: 'PUT', body: { name } })); }}>Rename</button>
                <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => window.confirm(`Delete "${c.name}" and all its dishes?`) && run(() => api(`/menu/categories/${c.id}`, { method: 'DELETE' }))}>Delete</button>
              </div>
            </div>
            <ul className="divide-y divide-stone-100">
              {c.items.length === 0 && <li className="px-5 py-4 text-sm text-stone-500">No dishes yet.</li>}
              {c.items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 px-5 py-3">
                  <DishImage src={i.imageUrl} alt="" className="h-12 w-12 flex-none rounded-lg text-xl" />
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${i.available ? '' : 'text-stone-400 line-through'}`}>{i.name}</p>
                    <p className="truncate text-xs text-stone-500">{i.description}</p>
                    <p className="mt-0.5 text-[11px] text-stone-400">
                      {i.optionGroups?.length > 0 && <span className="mr-2 font-semibold text-brand-700">{i.optionGroups.map((g) => `${g.name}: ${g.options.map((o) => o.name).join('/')}`).join(' · ')}</span>}
                      {i.recipe?.length ? `Recipe: ${i.recipe.map((r) => r.ingredient.name).join(', ')}` : 'No recipe (stock not tracked)'}
                      {i.left != null && <b className={`ml-2 ${i.left <= 5 ? 'text-red-600' : 'text-stone-500'}`}>{i.left === 0 ? 'Sold out' : `${i.left} portions left`}</b>}
                    </p>
                  </div>
                  <span className="font-bold">{money(i.price, currency)}</span>
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-500">
                    <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={i.available}
                      onChange={() => run(() => api(`/menu/items/${i.id}/availability`, { method: 'PATCH', body: { available: !i.available } }))} />
                    In stock
                  </label>
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => openEditor(i)}>Edit</button>
                  <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => window.confirm(`Delete ${i.name}?`) && run(() => api(`/menu/items/${i.id}`, { method: 'DELETE' }))}>✕</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
           <form onSubmit={saveItem} className="card max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{editing.id ? 'Edit dish' : 'New dish'}</h2>
            <div><label className="label" htmlFor="n">Name</label><input id="n" className="input" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label className="label" htmlFor="nu">Name in Urdu (optional)</label><input id="nu" className="input text-right" dir="rtl" value={editing.nameUr} onChange={(e) => setEditing({ ...editing, nameUr: e.target.value })} placeholder="چکن کڑاہی" /></div>
            <div><label className="label" htmlFor="d">Description</label><input id="d" className="input" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div><label className="label" htmlFor="du">Description in Urdu (optional)</label><input id="du" className="input text-right" dir="rtl" value={editing.descriptionUr} onChange={(e) => setEditing({ ...editing, descriptionUr: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="p">Price ({currency})</label><input id="p" className="input" type="number" min="0" required value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} /></div>
              <div>
                <label className="label" htmlFor="c">Category</label>
                <select id="c" className="input" value={editing.categoryId} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value })}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div><label className="label" htmlFor="i">Photo URL</label><input id="i" className="input" placeholder="https://…" value={editing.imageUrl} onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })} /></div>
            {editing.imageUrl && <DishImage key={editing.imageUrl} src={editing.imageUrl} alt="Preview" className="h-32 w-full rounded-xl" />}
            <div className="rounded-xl border border-stone-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">Recipe (per portion)</p>
                <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setEditing({ ...editing, recipe: [...editing.recipe, { ingredientId: '', qty: '' }] })}>+ Ingredient</button>
              </div>
              <p className="mt-0.5 text-xs text-stone-500">Each order deducts these from inventory. Leave empty to not track stock for this dish.</p>
              {editing.recipe.map((r, i) => {
                const ing = ingredients.find((x) => String(x.id) === r.ingredientId);
                return (
                  <div key={i} className="mt-2 flex gap-2">
                    <select className="input" value={r.ingredientId} onChange={(e) => setRecipeRow(i, { ingredientId: e.target.value })} aria-label="Ingredient">
                      <option value="">Choose…</option>
                      {ingredients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <input className="input w-24" type="number" min="1" placeholder="Qty" value={r.qty} onChange={(e) => setRecipeRow(i, { qty: e.target.value })} aria-label="Quantity" />
                    <span className="w-8 self-center text-xs text-stone-500">{ing?.unit}</span>
                    <button type="button" aria-label="Remove ingredient" className="text-stone-400 hover:text-red-600" onClick={() => setEditing({ ...editing, recipe: editing.recipe.filter((_, j) => j !== i) })}>✕</button>
                  </div>
                );
              })}
            </div>
            <div className="rounded-xl border border-stone-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">Sizes & add-ons</p>
                <span className="flex gap-3">
                  <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setEditing({ ...editing, groups: [...editing.groups, newGroup('size')] })}>+ Size (Half/Full)</button>
                  <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setEditing({ ...editing, groups: [...editing.groups, newGroup('addon')] })}>+ Add-ons</button>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-stone-500">Price is added to the dish price. Portion % scales the recipe (Full = 200%). Add-ons can use extra ingredients.</p>
              {editing.groups.map((g, gi) => (
                <div key={gi} className="mt-3 rounded-lg bg-stone-50 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input className="input w-32 py-1.5" value={g.name} onChange={(e) => setGroup(gi, { name: e.target.value })} aria-label="Group name" />
                    <input className="input w-28 py-1.5 text-right" dir="rtl" value={g.nameUr} onChange={(e) => setGroup(gi, { nameUr: e.target.value })} aria-label="Group name in Urdu" placeholder="اردو" />
                    <label className="flex items-center gap-1 text-xs font-semibold"><input type="checkbox" checked={g.required} onChange={(e) => setGroup(gi, { required: e.target.checked })} className="accent-brand-600" /> Required</label>
                    <label className="flex items-center gap-1 text-xs font-semibold"><input type="checkbox" checked={g.multi} onChange={(e) => setGroup(gi, { multi: e.target.checked })} className="accent-brand-600" /> Pick many</label>
                    <button type="button" className="ml-auto text-xs text-red-600" onClick={() => setEditing({ ...editing, groups: editing.groups.filter((_, j) => j !== gi) })}>Remove group</button>
                  </div>
                  {g.options.map((o, oi) => (
                    <div key={oi} className="mt-2 rounded-md bg-white p-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input className="input w-36 py-1.5" placeholder="Choice" value={o.name} onChange={(e) => setOpt(gi, oi, { name: e.target.value })} aria-label="Choice name" />
                        <input className="input w-24 py-1.5 text-right" dir="rtl" placeholder="اردو" value={o.nameUr} onChange={(e) => setOpt(gi, oi, { nameUr: e.target.value })} aria-label="Choice in Urdu" />
                        <input className="input w-24 py-1.5" type="number" placeholder="+ Rs" value={o.priceDelta} onChange={(e) => setOpt(gi, oi, { priceDelta: e.target.value })} aria-label="Extra price" />
                        <input className="input w-20 py-1.5" type="number" min="10" placeholder="%" value={o.portionPct} onChange={(e) => setOpt(gi, oi, { portionPct: e.target.value })} aria-label="Portion percent" title="Portion %" />
                        <button type="button" className="text-xs text-brand-600" onClick={() => setOpt(gi, oi, { extras: [...(o.extras || []), { ingredientId: '', qty: '' }] })}>+ ingredient</button>
                        <button type="button" aria-label="Remove choice" className="text-stone-400 hover:text-red-600" onClick={() => setGroup(gi, { options: g.options.filter((_, k) => k !== oi) })}>✕</button>
                      </div>
                      {(o.extras || []).map((x, xi) => (
                        <div key={xi} className="mt-1.5 flex gap-2 pl-4">
                          <select className="input py-1 text-xs" value={x.ingredientId} aria-label="Extra ingredient"
                            onChange={(e) => setOpt(gi, oi, { extras: o.extras.map((y, z) => (z === xi ? { ...y, ingredientId: e.target.value } : y)) })}>
                            <option value="">Ingredient…</option>
                            {ingredients.map((ii) => <option key={ii.id} value={ii.id}>{ii.name} ({ii.unit})</option>)}
                          </select>
                          <input className="input w-20 py-1 text-xs" type="number" min="1" placeholder="Qty" value={x.qty} aria-label="Extra quantity"
                            onChange={(e) => setOpt(gi, oi, { extras: o.extras.map((y, z) => (z === xi ? { ...y, qty: e.target.value } : y)) })} />
                          <button type="button" aria-label="Remove ingredient" className="text-stone-400" onClick={() => setOpt(gi, oi, { extras: o.extras.filter((_, z) => z !== xi) })}>✕</button>
                        </div>
                      ))}
                    </div>
                  ))}
                  <button type="button" className="mt-2 text-xs font-semibold text-brand-600" onClick={() => setGroup(gi, { options: [...g.options, { name: '', nameUr: '', priceDelta: '', portionPct: '100', extras: [] }] })}>+ Choice</button>
                </div>
              ))}
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn-primary">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
