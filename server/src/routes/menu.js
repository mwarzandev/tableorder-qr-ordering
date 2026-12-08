// Menu, categories and restaurant settings (owner manages, staff can read)
import { Router } from 'express';
import { z } from 'zod';
import { eq, asc, inArray } from 'drizzle-orm';
import { db, schema, ah, auth, validate, HttpError, toId, audit, realtime } from '../lib.js';
import { portionsLeft } from '../services/inventory.js';

const { categories, menuItems, settings, optionGroups, options, optionRecipeItems, ingredients, deliveryAreas } = schema;
const r = Router();

const one = (rows) => {
  if (!rows[0]) throw new HttpError(404, 'Record not found');
  return rows[0];
};

// ---- Categories ----
// Staff view of the menu, with recipes and how many portions the stock allows
r.get('/categories', auth(), ah(async (_req, res) => {
  const list = await db.query.categories.findMany({
    orderBy: [asc(categories.sort), asc(categories.id)],
    with: { items: { orderBy: asc(menuItems.name), with: {
      recipe: { with: { ingredient: { columns: { id: true, name: true, unit: true } } } },
      optionGroups: { orderBy: asc(optionGroups.sort), with: { options: { orderBy: asc(options.sort), with: { recipe: true } } } },
    } } },
  });
  const left = await portionsLeft(db, list.flatMap((c) => c.items.map((i) => i.id)));
  res.json(list.map((c) => ({
    ...c,
    items: c.items.map((i) => {
      const n = left.get(i.id);
      return { ...i, left: Number.isFinite(n) ? n : null, soldOut: n === 0 };
    }),
  })));
}));

const categorySchema = z.object({ name: z.string().min(1), nameUr: z.string().max(80).optional(), sort: z.number().int().optional() });

r.post('/categories', auth('ADMIN'), ah(async (req, res) => {
  res.status(201).json(one(await db.insert(categories).values(validate(categorySchema, req.body)).returning()));
}));

r.put('/categories/:id', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(categorySchema.partial(), req.body);
  res.json(one(await db.update(categories).set(data).where(eq(categories.id, toId(req.params.id))).returning()));
}));

r.delete('/categories/:id', auth('ADMIN'), ah(async (req, res) => {
  await db.delete(categories).where(eq(categories.id, toId(req.params.id)));
  res.json({ ok: true });
}));

// ---- Menu items ----
const itemSchema = z.object({
  name: z.string().min(1),
  nameUr: z.string().max(80).optional().default(''),
  description: z.string().optional().default(''),
  descriptionUr: z.string().max(300).optional().default(''),
  price: z.number().int().min(0),
  imageUrl: z.string().optional().default(''),
  available: z.boolean().optional().default(true),
  categoryId: z.number().int(),
});

r.post('/items', auth('ADMIN'), ah(async (req, res) => {
  res.status(201).json(one(await db.insert(menuItems).values(validate(itemSchema, req.body)).returning()));
}));

r.put('/items/:id', auth('ADMIN'), ah(async (req, res) => {
  const id = toId(req.params.id);
  const data = validate(itemSchema.partial(), req.body);
  const [before] = await db.select().from(menuItems).where(eq(menuItems.id, id));
  const row = one(await db.update(menuItems).set(data).where(eq(menuItems.id, id)).returning());
  if (before && data.price != null && before.price !== data.price) audit(req, 'PRICE_CHANGE', 'menu_item', id, { name: row.name, from: before.price, to: row.price });
  res.json(row);
}));

// Replace all sizes / add-ons of a dish in one go
const optionsSchema = z.object({
  groups: z.array(z.object({
    name: z.string().trim().min(1).max(40),
    nameUr: z.string().max(40).optional().default(''),
    required: z.boolean(),
    multi: z.boolean(),
    options: z.array(z.object({
      name: z.string().trim().min(1).max(40),
      nameUr: z.string().max(40).optional().default(''),
      priceDelta: z.number().int().min(-100000).max(100000),
      portionPct: z.number().int().min(10).max(1000).optional().default(100),
      available: z.boolean().optional().default(true),
      recipe: z.array(z.object({ ingredientId: z.number().int(), qty: z.number().int().min(1) })).max(10).optional().default([]),
    })).min(1, 'Each group needs at least one choice').max(20),
  })).max(8),
});

r.put('/items/:id/options', auth('ADMIN'), ah(async (req, res) => {
  const menuItemId = toId(req.params.id);
  const { groups } = validate(optionsSchema, req.body);
  const [dish] = await db.select({ id: menuItems.id }).from(menuItems).where(eq(menuItems.id, menuItemId));
  if (!dish) throw new HttpError(404, 'Dish not found');
  const ingIds = [...new Set(groups.flatMap((g) => g.options.flatMap((o) => o.recipe.map((x) => x.ingredientId))))];
  if (ingIds.length) {
    const found = await db.select({ id: ingredients.id }).from(ingredients).where(inArray(ingredients.id, ingIds));
    if (found.length !== ingIds.length) throw new HttpError(400, 'Some ingredients no longer exist');
  }
  await db.transaction(async (tx) => {
    await tx.delete(optionGroups).where(eq(optionGroups.menuItemId, menuItemId));
    for (const [gi, g] of groups.entries()) {
      const [grp] = await tx.insert(optionGroups).values({ menuItemId, name: g.name, nameUr: g.nameUr, required: g.required, multi: g.multi, sort: gi }).returning();
      for (const [oi, o] of g.options.entries()) {
        const [opt] = await tx.insert(options).values({ groupId: grp.id, name: o.name, nameUr: o.nameUr, priceDelta: o.priceDelta, portionPct: o.portionPct, available: o.available, sort: oi }).returning();
        if (o.recipe.length) await tx.insert(optionRecipeItems).values(o.recipe.map((x) => ({ optionId: opt.id, ingredientId: x.ingredientId, qty: x.qty })));
      }
    }
  });
  audit(req, 'OPTIONS_CHANGE', 'menu_item', menuItemId, { groups: groups.length });
  res.json(await db.query.optionGroups.findMany({ where: eq(optionGroups.menuItemId, menuItemId), orderBy: asc(optionGroups.sort), with: { options: { orderBy: asc(options.sort), with: { recipe: true } } } }));
}));

// Kitchen can also mark an item "out of stock"
r.patch('/items/:id/availability', auth('ADMIN', 'KITCHEN'), ah(async (req, res) => {
  const { available } = validate(z.object({ available: z.boolean() }), req.body);
  res.json(one(await db.update(menuItems).set({ available }).where(eq(menuItems.id, toId(req.params.id))).returning()));
}));

r.delete('/items/:id', auth('ADMIN'), ah(async (req, res) => {
  await db.delete(menuItems).where(eq(menuItems.id, toId(req.params.id)));
  res.json({ ok: true });
}));

// ---- Settings ----
r.get('/settings', auth(), ah(async (_req, res) => {
  res.json(one(await db.select().from(settings).where(eq(settings.id, 1))));
}));

r.put('/settings', auth('ADMIN'), ah(async (req, res) => {
  const day = z.object({ open: z.string().regex(/^\d{2}:\d{2}$/), close: z.string().regex(/^\d{2}:\d{2}$/), closed: z.boolean().optional().default(false) });
  const data = validate(z.object({
    name: z.string().min(1).optional(),
    nameUr: z.string().max(80).optional(),
    currency: z.string().min(1).optional(),
    taxPercent: z.number().min(0).max(100).optional(),
    takeawayEnabled: z.boolean().optional(),
    deliveryEnabled: z.boolean().optional(),
    deliveryFee: z.number().int().min(0).optional(),
    minDeliveryOrder: z.number().int().min(0).optional(),
    openingHours: z.record(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']), day).nullable().optional(),
    onlinePaused: z.boolean().optional(),
    loyaltyEnabled: z.boolean().optional(),
    pointsPer100: z.number().int().min(0).max(100).optional(),
    minRedeem: z.number().int().min(1).optional(),
    googleReviewUrl: z.union([z.literal(''), z.string().url()]).optional(),
    taxAuthority: z.enum(['', 'FBR', 'SRB', 'PRA', 'KPRA', 'BRA']).optional(),
    ntn: z.string().max(30).optional(),
    strn: z.string().max(30).optional(),
    posId: z.string().max(30).optional(),
    receiptFooter: z.string().max(200).optional(),
    phone: z.string().max(30).optional(),
    address: z.string().max(200).optional(),
  }), req.body);
  const row = one(await db.update(settings).set(data).where(eq(settings.id, 1)).returning());
  audit(req, 'SETTINGS_CHANGE', 'settings', 1, { fields: Object.keys(data) });
  realtime.io?.emit('menu:changed');
  res.json(row);
}));

// ---- Delivery areas (each with its own fee and minimum order) ----
const areaSchema = z.object({
  name: z.string().trim().min(2).max(60),
  fee: z.number().int().min(0),
  minOrder: z.number().int().min(0),
  active: z.boolean().optional().default(true),
});
r.get('/areas', auth(), ah(async (_req, res) => res.json(await db.select().from(deliveryAreas).orderBy(asc(deliveryAreas.name)))));
r.post('/areas', auth('ADMIN'), ah(async (req, res) => res.status(201).json(one(await db.insert(deliveryAreas).values(validate(areaSchema, req.body)).returning()))));
r.put('/areas/:id', auth('ADMIN'), ah(async (req, res) => res.json(one(await db.update(deliveryAreas).set(validate(areaSchema, req.body)).where(eq(deliveryAreas.id, toId(req.params.id))).returning()))));
r.delete('/areas/:id', auth('ADMIN'), ah(async (req, res) => {
  await db.delete(deliveryAreas).where(eq(deliveryAreas.id, toId(req.params.id)));
  res.json({ ok: true });
}));

export default r;
