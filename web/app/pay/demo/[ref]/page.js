'use client';
// Built-in test checkout used when no real JazzCash / Easypaisa merchant keys are set.
// Clearly marked as a demo so nobody mistakes it for a real payment page.
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { money, PAY_METHOD } from '@/lib/format';

export default function DemoCheckout() {
  const { ref } = useParams();
  const router = useRouter();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('03001234567');

  useEffect(() => { api(`/public/payments/${ref}`, { auth: false }).then(setPayment).catch((e) => setError(e.message)); }, [ref]);

  async function finish(success) {
    setBusy(true);
    try {
      await api(`/public/payments/${ref}/demo`, { method: 'POST', auth: false, body: { success } });
    } catch (e) { setError(e.message); }
    router.replace(`/pay/result?ref=${ref}`);
  }

  async function back() {
    await api(`/public/payments/${ref}/cancel`, { method: 'POST', auth: false }).catch(() => {});
    router.replace(payment?.returnPath || '/');
  }

  if (error) return <main className="flex min-h-screen items-center justify-center p-8 text-center font-bold">{error}</main>;
  if (!payment) return <main className="flex min-h-screen items-center justify-center text-stone-500">Loading…</main>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
      <div className="card w-full max-w-sm overflow-hidden">
        <div className="bg-amber-400 px-5 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-amber-950">
          Demo checkout · no real money
        </div>
        <div className="p-6">
          <p className="text-sm text-stone-500">{PAY_METHOD[payment.provider]} (test mode)</p>
          <p className="mt-1 text-3xl font-extrabold">{money(payment.amount)}</p>
          <p className="mt-1 text-xs text-stone-500">Reference {payment.ref}</p>
          {payment.status !== 'PENDING' ? (
            <p className="mt-6 rounded-lg bg-stone-100 p-3 text-sm">This payment is already {payment.status.toLowerCase()}.</p>
          ) : (
            <>
              <label className="label mt-6" htmlFor="ph">Wallet number</label>
              <input id="ph" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <p className="mt-1.5 text-xs text-stone-500">In live mode the customer enters this on the real {PAY_METHOD[payment.provider]} page and approves with their PIN.</p>
              <button onClick={() => finish(true)} disabled={busy} className="btn-primary mt-5 w-full py-3">Approve payment</button>
              <button onClick={() => finish(false)} disabled={busy} className="btn-ghost mt-2 w-full">Simulate a failed payment</button>
              <button onClick={back} disabled={busy} className="mt-3 w-full text-sm font-semibold text-stone-500">Cancel and go back</button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
