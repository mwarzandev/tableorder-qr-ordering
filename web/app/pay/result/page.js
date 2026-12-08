'use client';
// Where the customer lands after paying. Waits for the server to confirm the payment.
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useSocket } from '@/lib/socket';
import { money } from '@/lib/format';

function Result() {
  const ref = useSearchParams().get('ref') || '';
  const [p, setP] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/public/payments/${encodeURIComponent(ref)}`, { auth: false }).then(setP).catch((e) => setError(e.message)), [ref]);
  useEffect(() => { load(); }, [load]);
  useSocket({ 'payment:updated': load }, { onConnect: (s) => s.emit('payment:track', { ref }) });

  // Gateways can take a few seconds to confirm: check again while pending
  useEffect(() => {
    if (p?.status !== 'PENDING') return undefined;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [p?.status, load]);

  if (error) return <p className="font-bold">{error}</p>;
  if (!p) return <p className="text-stone-500">Checking your payment…</p>;

  const view = {
    PAID: { icon: '✅', title: 'Payment successful', text: `${money(p.amount)} received. Your order is confirmed.` },
    FAILED: { icon: '❌', title: 'Payment not completed', text: p.message || 'The payment did not go through. You can try again or pay cash.' },
    PENDING: { icon: '⏳', title: 'Confirming payment…', text: p.message || 'Waiting for confirmation from the payment provider.' },
  }[p.status];

  return (
    <div className="card w-full max-w-sm p-8 text-center">
      <div className="text-5xl">{view.icon}</div>
      <h1 className="mt-4 text-2xl font-extrabold">{view.title}</h1>
      <p className="mt-2 text-stone-600">{view.text}</p>
      <Link href={p.returnPath || '/'} className="btn-primary mt-6 w-full">{p.status === 'FAILED' ? 'Back to my order' : 'Track my order'}</Link>
    </div>
  );
}

export default function PayResult() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
      <Suspense><Result /></Suspense>
    </main>
  );
}
