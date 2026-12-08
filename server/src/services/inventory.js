// Inventory: every dish can have a recipe (ingredients per portion), sizes can scale it
// (Full = 200% of the base recipe) and add-ons can use extra ingredients.
// Placing an order deducts stock, cancelling gives it back, editing applies the difference.
// Dishes without a recipe are not stock-tracked.
import { and, eq, gte, inArray, sql, lte } from 'drizzle-orm';
import { schema, HttpError, realtime } from '../lib.js';

const { ingredients, recipeItems, stockMovements, options, optionRecipeItems } = schema;

const optionIdsOf = (line) => (line.options || []).map((o) => o.id).concat(line.optionIds || []).filter(Boolean);

// lines: [{ menuItemId, qty, options: [{ id, portionPct }] }] -> Map(ingredientId -> amount needed)
export async function ingredientNeeds(tx, lines) {
  const ids = [...new Set(lines.map((l) => l.menuItemId).filter(Boolean))];
  const optIds = [...new Set(lines.flatMap(optionIdsOf))];
  const need = new Map();
  const add = (id, q) => need.set(id, (need.get(id) || 0) + q);
  if (ids.length) {
    const recipe = await tx.select().from(recipeItems).where(inArray(recipeItems.menuItemId, ids));
    for (const line of lines) {
      const pct = (line.options || []).reduce((p, o) => (o.portionPct && o.portionPct !== 100 ? (p * o.portionPct) / 100 : p), 100);
      for (const r of recipe.filter((x) => x.menuItemId === line.menuItemId)) add(r.ingredientId, Math.ceil((r.qty * pct) / 100) * line.qty);
    }
  }
  if (optIds.length) {
    const extra = await tx.select().from(optionRecipeItems).where(inArray(optionRecipeItems.optionId, optIds));
    for (const line of lines) {
      for (const oid of optionIdsOf(line)) for (const r of extra.filter((x) => x.optionId === oid)) add(r.ingredientId, r.qty * line.qty);
    }
  }
  return need;
}

// Applies stock changes atomically. A negative change only succeeds if enough stock exists,
// so two guests can never both get the last portion.
async function applyChanges(tx, changes, { reason, orderId, userId, note = '' }) {
  const short = [];
  for (const [ingredientId, change] of changes) {
    if (change === 0) continue;
    const where = change < 0
      ? and(eq(ingredients.id, ingredientId), gte(ingredients.stock, -change))
      : eq(ingredients.id, ingredientId);
    const updated = await tx.update(ingredients).set({ stock: sql`${ingredients.stock} + ${change}` }).where(where).returning({ id: ingredients.id });
    if (!updated.length) { short.push(ingredientId); continue; }
    await tx.insert(stockMovements).values({ ingredientId, change, reason, orderId, userId, note });
  }
  if (short.length) {
    const rows = await tx.select({ name: ingredients.name }).from(ingredients).where(inArray(ingredients.id, short));
    throw new HttpError(409, `Sorry, not enough stock (${rows.map((r) => r.name).join(', ')}). Please reduce the quantity or choose another dish.`);
  }
}

export async function consumeForLines(tx, lines, ctx) {
  const need = await ingredientNeeds(tx, lines);
  await applyChanges(tx, [...need].map(([id, q]) => [id, -q]), ctx);
}

export async function restoreForLines(tx, lines, ctx) {
  const need = await ingredientNeeds(tx, lines);
  await applyChanges(tx, [...need].map(([id, q]) => [id, q]), ctx);
}

// Edit: only the difference between old and new lines is applied
export async function applyEditDiff(tx, oldLines, newLines, ctx) {
  const before = await ingredientNeeds(tx, oldLines);
  const after = await ingredientNeeds(tx, newLines);
  const ids = new Set([...before.keys(), ...after.keys()]);
  const diffs = [...ids].map((id) => [id, (before.get(id) || 0) - (after.get(id) || 0)]);
  await applyChanges(tx, diffs.filter(([, d]) => d > 0), ctx);
  await applyChanges(tx, diffs.filter(([, d]) => d < 0), ctx);
}

// How many base portions of each dish can still be made. Infinity = not tracked.
export async function portionsLeft(db, menuItemIds) {
  const result = new Map(menuItemIds.map((id) => [id, Infinity]));
  if (!menuItemIds.length) return result;
  const rows = await db.select({ menuItemId: recipeItems.menuItemId, qty: recipeItems.qty, stock: ingredients.stock })
    .from(recipeItems).innerJoin(ingredients, eq(recipeItems.ingredientId, ingredients.id))
    .where(inArray(recipeItems.menuItemId, menuItemIds));
  for (const r of rows) {
    const portions = r.qty > 0 ? Math.floor(r.stock / r.qty) : Infinity;
    result.set(r.menuItemId, Math.min(result.get(r.menuItemId), portions));
  }
  return result;
}

export async function lowStock(db) {
  return db.select().from(ingredients).where(lte(ingredients.stock, ingredients.lowLevel)).orderBy(ingredients.name);
}

// Tell staff screens when something runs low, and guests' menus to refresh sold-out dishes
export async function notifyStockChange(db) {
  if (!realtime.io) return;
  realtime.io.to('staff').emit('inventory:low', await lowStock(db));
  realtime.io.emit('menu:changed');
}

export { options };
