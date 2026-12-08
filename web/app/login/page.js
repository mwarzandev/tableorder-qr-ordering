'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, saveSession } from '@/lib/api';
import { HOME_FOR_ROLE } from '@/lib/auth';

const DEMO = { owner: 'owner@demo.com', kitchen: 'kitchen@demo.com', waiter: 'waiter@demo.com' };

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const demo = params.get('demo');
    if (demo && DEMO[demo]) { setEmail(DEMO[demo]); setPassword('demo1234'); }
  }, [params]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
      saveSession(session);
      const next = params.get('next');
      router.replace(next && next.startsWith('/') ? next : HOME_FOR_ROLE[session.user.role]);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="card w-full max-w-sm p-7">
      <Link href="/" className="text-sm font-semibold text-brand-600">← TableOrder</Link>
      <h1 className="mt-3 text-2xl font-extrabold">Staff login</h1>
      <p className="mt-1 text-sm text-stone-500">Owner, kitchen and waiter accounts</p>
      <div className="mt-6 space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </div>
      <div className="mt-6 border-t border-stone-100 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Quick demo</p>
        <div className="mt-2 flex gap-2">
          {Object.entries(DEMO).map(([k, v]) => (
            <button key={k} type="button" className="btn-ghost flex-1 px-2 py-1.5 text-xs capitalize" onClick={() => { setEmail(v); setPassword('demo1234'); }}>{k}</button>
          ))}
        </div>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
      <Suspense><LoginForm /></Suspense>
    </main>
  );
}
