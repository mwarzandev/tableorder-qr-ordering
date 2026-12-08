export const money = (amount, currency = 'Rs') => `${currency} ${Number(amount || 0).toLocaleString('en-PK')}`;

// "Chicken Karahi (Full, Spicy)"
export const optionText = (opts, ur = false) => (opts || []).map((o) => (ur && o.nameUr ? o.nameUr : o.name)).join(', ');
export const lineName = (i, ur = false) => (i.options?.length ? `${i.name} (${optionText(i.options, ur)})` : i.name);

export function timeAgo(date, now = Date.now()) {
  const mins = Math.floor((now - new Date(date).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
}

export const clock = (date) => new Date(date).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });

export const STATUS = {
  AWAITING_PAYMENT: { label: 'Awaiting payment', guest: 'Waiting for your payment', color: 'bg-purple-100 text-purple-800' },
  PENDING: { label: 'New', guest: 'Order received', color: 'bg-amber-100 text-amber-800' },
  PREPARING: { label: 'Preparing', guest: 'Being prepared', color: 'bg-blue-100 text-blue-800' },
  READY: { label: 'Ready', guest: 'Ready, coming to your table', color: 'bg-emerald-100 text-emerald-800' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', guest: 'On the way to you 🛵', color: 'bg-cyan-100 text-cyan-800' },
  SERVED: { label: 'Served', guest: 'Served. Enjoy your meal!', color: 'bg-stone-200 text-stone-700' },
  CANCELLED: { label: 'Cancelled', guest: 'Cancelled', color: 'bg-red-100 text-red-700' },
};

export const TYPE = {
  DINE_IN: { label: 'Dine-in', icon: '🍽️', color: 'bg-stone-100 text-stone-700' },
  TAKEAWAY: { label: 'Takeaway', icon: '🥡', color: 'bg-violet-100 text-violet-800' },
  DELIVERY: { label: 'Delivery', icon: '🛵', color: 'bg-cyan-100 text-cyan-800' },
};

export const PAY_METHOD = { CASH: 'Cash', CARD: 'Card', JAZZCASH: 'JazzCash', EASYPAISA: 'Easypaisa', ONLINE: 'Online' };

// Status wording that depends on the order type
export function statusLabel(order, forGuest = false) {
  if (order.status === 'SERVED') {
    if (order.type === 'TAKEAWAY') return forGuest ? 'Picked up. Enjoy!' : 'Picked up';
    if (order.type === 'DELIVERY') return forGuest ? 'Delivered. Enjoy your meal!' : 'Delivered';
  }
  if (forGuest && order.status === 'READY') {
    if (order.type === 'TAKEAWAY') return 'Ready for pickup!';
    if (order.type === 'DELIVERY') return 'Packed, rider leaving soon';
  }
  return forGuest ? STATUS[order.status]?.guest : STATUS[order.status]?.label;
}

export const flowFor = (type) => (type === 'DELIVERY'
  ? ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'SERVED']
  : ['PENDING', 'PREPARING', 'READY', 'SERVED']);

export function nextStatus(order) {
  const flow = flowFor(order.type);
  const i = flow.indexOf(order.status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

export function nextLabel(order) {
  const n = nextStatus(order);
  if (n === 'PREPARING') return 'Start cooking';
  if (n === 'READY') return 'Mark ready';
  if (n === 'OUT_FOR_DELIVERY') return 'Send with rider';
  if (n === 'SERVED') return order.type === 'DINE_IN' ? 'Mark served' : order.type === 'TAKEAWAY' ? 'Picked up' : 'Delivered';
  return null;
}

// Stock in base units -> readable (12500 g -> 12.5 kg)
export function qtyLabel(qty, unit) {
  if (unit === 'g' && Math.abs(qty) >= 1000) return `${+(qty / 1000).toFixed(2)} kg`;
  if (unit === 'ml' && Math.abs(qty) >= 1000) return `${+(qty / 1000).toFixed(2)} L`;
  return `${qty.toLocaleString()} ${unit}`;
}

// Short beep for new orders, made with the Web Audio API (no sound file needed)
export function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((t) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* sound not available */ }
}
