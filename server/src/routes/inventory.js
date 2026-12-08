// Inventory: ingredients, stock in/out, recipes, history (owner; kitchen can view and record waste)
import { Router } from 'express';
import { z } from 'zod';
import { and, eq, asc, desc, sql, gte, inArray } from 'drizzle-orm';
import { db, schema, ah, auth, validate, HttpError, toId, audit } from '../lib.js';
import { lowStock, notifyStockChange } from '../services/inventory.js';

const { ingredients, recipeItems, stockMovements, menuItems } = schema;
const r = Router();

// All ingredients with which dishes use them
r.get('/ingredients', auth('ADMIN', 'KITCHEN'), ah(async (_req, res) => {
  const list = await db.query.ingredients.findMany({
    orderBy: asc(ingredients.name),
    with: { recipeItems: { columns: { qty: true }, with: { menuItem: { columns: { id: true, name: true } } } } },
  });
  res.json(list.map((i) => ({ ...i, low: i.stock <= i.lowLevel, usedIn: i.recipeItems.map((x) => ({ ...x.menuItem, qty: x.qty })), recipeItems: undefined })));
}));

r.get('/low', auth(), ah(async (_req, res) => res.json(await lowStock(db))));

const ingredientSchema = z.object({
  name: z.string().trim().min(1).max(60),
  unit: z.enum(['g', 'ml', 'pcs']),
  lowLevel: z.number().int().min(0),
});

r.post('/ingredients', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(ingredientSchema.extend({ stock: z.number().int().min(0).optional().default(0) }), req.body);
  const [exists] = await db.select({ id: ingredients.id }).from(ingredients).where(eq(ingredients.name, data.name));
  if (exists) throw new HttpError(400, 'An ingredient with this name already exists');
  const row = await db.transaction(async (tx) => {
    const [ing] = await tx.insert(ingredients).values(data).returning();
    if (data.stock > 0) await tx.insert(stockMovements).values({ ingredientId: ing.id, change: data.stock, reason: 'PURCHASE', note: 'Opening stock', userId: req.user.id });
    return ing;
  });
  notifyStockChange(db).catch(() => {});
  res.status(201).json(row);
}));

r.put('/ingredients/:id', auth('ADMIN'), ah(async (req, res) => {
  const [row] = await db.update(ingredients).set(validate(ingredientSchema, req.body)).where(eq(ingredients.id, toId(req.params.id))).returning();
  if (!row) throw new HttpError(404, 'Ingredient not found');
  notifyStockChange(db).catch(() => {});
  res.json(row);
}));

r.delete('/ingredients/:id', auth('ADMIN'), ah(async (req, res) => {
  await db.delete(ingredients).where(eq(ingredients.id, toId(req.params.id)));
  notifyStockChange(db).catch(() => {});
  res.json({ ok: true });
}));

// Stock in / out. PURCHASE adds, WASTE removes, ADJUST sets the counted amount.
r.post('/ingredients/:id/stock', auth('ADMIN', 'KITCHEN'), ah(async (req, res) => {
  const data = validate(z.object({
    reason: z.enum(['PURCHASE', 'WASTE', 'ADJUST']),
    qty: z.number().int().min(0),
    note: z.string().max(200).optional().default(''),
  }), req.body);
  if (req.user.role === 'KITCHEN' && data.reason !== 'WASTE') throw new HttpError(403, 'Kitchen can only record waste');
  const id = toId(req.params.id);
  const row = await db.transaction(async (tx) => {
    const [ing] = await tx.select().from(ingredients).where(eq(ingredients.id, id));
    if (!ing) throw new HttpError(404, 'Ingredient not found');
    const change = data.reason === 'PURCHASE' ? data.qty : data.reason === 'WASTE' ? -data.qty : data.qty - ing.stock;
    if (change === 0) return ing;
    const where = change < 0 ? and(eq(ingredients.id, id), gte(ingredients.stock, -change)) : eq(ingredients.id, id);
    const [updated] = await tx.update(ingredients).set({ stock: sql`${ingredients.stock} + ${change}` }).where(where).returning();
    if (!updated) throw new HttpError(400, `Only ${ing.stock} ${ing.unit} in stock`);
    await tx.insert(stockMovements).values({ ingredientId: id, change, reason: data.reason, note: data.note, userId: req.user.id });
    return updated;
  });
  audit(req, `STOCK_${data.reason}`, 'ingredient', id, { name: row.name, qty: data.qty, stock: row.stock, note: data.note });
  notifyStockChange(db).catch(() => {});
  res.json(row);
}));

r.get('/movements', auth('ADMIN'), ah(async (req, res) => {
  const ingredientId = req.query.ingredientId ? toId(req.query.ingredientId) : null;
  res.json(await db.query.stockMovements.findMany({
    where: ingredientId ? eq(stockMovements.ingredientId, ingredientId) : undefined,
    with: { ingredient: { columns: { name: true, unit: true } } },
    orderBy: desc(stockMovements.createdAt),
    limit: 200,
  }));
}));

// ---- Recipes ----
r.get('/recipes/:menuItemId', auth('ADMIN'), ah(async (req, res) => {
  res.json(await db.query.recipeItems.findMany({
    where: eq(recipeItems.menuItemId, toId(req.params.menuItemId)),
    with: { ingredient: true },
  }));
}));

// Replace the whole recipe of a dish
r.put('/recipes/:menuItemId', auth('ADMIN'), ah(async (req, res) => {
  const menuItemId = toId(req.params.menuItemId);
  const { items } = validate(z.object({
    items: z.array(z.object({ ingredientId: z.number().int(), qty: z.number().int().min(1) })).max(30),
  }), req.body);
  const [dish] = await db.select({ id: menuItems.id }).from(menuItems).where(eq(menuItems.id, menuItemId));
  if (!dish) throw new HttpError(404, 'Dish not found');
  const unique = new Map(items.map((i) => [i.ingredientId, i.qty]));
  if (unique.size) {
    const found = await db.select({ id: ingredients.id }).from(ingredients).where(inArray(ingredients.id, [...unique.keys()]));
    if (found.length !== unique.size) throw new HttpError(400, 'Some ingredients no longer exist');
  }
  await db.transaction(async (tx) => {
    await tx.delete(recipeItems).where(eq(recipeItems.menuItemId, menuItemId));
    if (unique.size) await tx.insert(recipeItems).values([...unique].map(([ingredientId, qty]) => ({ menuItemId, ingredientId, qty })));
  });
  notifyStockChange(db).catch(() => {});
  res.json(await db.query.recipeItems.findMany({ where: eq(recipeItems.menuItemId, menuItemId), with: { ingredient: true } }));
}));

export default r;
