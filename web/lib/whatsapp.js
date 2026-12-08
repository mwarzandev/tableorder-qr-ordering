// Click-to-WhatsApp links (free, no API needed): opens WhatsApp with the message ready to send.
// For fully automatic messages, connect the WhatsApp Business (Cloud) API later.
import { money, lineName } from './format';

export function waNumber(phone) {
  let d = String(phone || '').replace(/[^0-9]/g, '');
  if (d.startsWith('0')) d = `92${d.slice(1)}`;
  return d;
}

export const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

export function billText(order, settings, origin) {
  const c = settings?.currency || 'Rs';
  const lines = order.items.map((i) => `${i.qty} x ${lineName(i)}  ${money(i.qty * i.price, c)}`);
  return [
    `*${settings?.name || 'Restaurant'}*`,
    `Order #${order.id}`,
    '',
    ...lines,
    '',
    order.discount ? `Discount: -${money(order.discount, c)}` : null,
    order.pointsUsed ? `Points used: -${money(order.pointsUsed, c)}` : null,
    order.tax ? `Tax: ${money(order.tax, c)}` : null,
    order.deliveryFee ? `Delivery: ${money(order.deliveryFee, c)}` : null,
    `*Total: ${money(order.total, c)}* ${order.paymentStatus === 'PAID' ? '(Paid)' : ''}`,
    order.pointsEarned ? `You earned ${order.pointsEarned} points 🎉` : null,
    order.trackToken && origin ? `\nTrack / rate your order: ${origin}/track/${order.trackToken}` : null,
    '',
    'Thank you!',
  ].filter((x) => x !== null).join('\n');
}
