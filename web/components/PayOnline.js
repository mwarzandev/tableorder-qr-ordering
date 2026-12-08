'use client';
// Payment choice sheet: JazzCash / Easypaisa, wallet or card
import { useState } from 'react';
import { payOnline } from '@/lib/pay';
import { money } from '@/lib/format';

const OPTIONS = [
  { provider: 'JAZZCASH', method: 'WALLET', title: 'JazzCash wallet', sub: 'Pay from your JazzCash account', badge: 'bg-red-600' },
  { provider: 'EASYPAISA', method: 'WALLET', title: 'Easypaisa wallet', sub: 'Pay from your Easypaisa account', badge: 'bg-emerald-600' },
  { provider: 'JAZZCASH', method: 'CARD', title: 'Debit / credit card', sub: 'Visa or Mastercard', badge: 'bg-ink-900' },
];

export default function PayOnline({ amount, currency, target, modes = {}, onClose }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const demo = OPTIONS.some((o) => modes[o.provider] === 'DEMO');

  async function pay(o) {
    setError('');
    setBusy(o.title);
    try {
      await payOnline({ provider: o.provider, method: o.method, ...target });
    } catch (e) {
      setError(e.message);
      setBusy('');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">Pay {money(amount, currency)}</h2>
          <button onClick={onClose} className="text-sm font-semibold text-stone-500">Close</button>
        </div>
        {demo && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Demo mode: no real money is charged.</p>}
        <div className="mt-4 space-y-2">
          {OPTIONS.map((o) => (
            <button key={o.title} disabled={!!busy} onClick={() => pay(o)}
              className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 p-4 text-left hover:border-brand-500 disabled:opacity-60">
              <span className={`h-10 w-10 flex-none rounded-xl ${o.badge}`} aria-hidden="true" />
              <span className="flex-1">
                <span className="block font-bold">{o.title}</span>
                <span className="block text-xs text-stone-500">{o.sub}</span>
              </span>
              <span className="text-sm font-semibold text-brand-600">{busy === o.title ? 'Opening…' : '→'}</span>
            </button>
          ))}
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="mt-4 text-center text-xs text-stone-400">You will be sent to a secure payment page and brought back here.</p>
      </div>
    </div>
  );
}
