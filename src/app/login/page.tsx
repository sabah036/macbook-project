'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Lock } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

/** Only allow redirects back into this app (a path like "/inventory", never "//evil.com"). */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/intake';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await getSupabaseBrowserClient().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (err) {
      setBusy(false);
      setError(
        err.message.toLowerCase().includes('invalid')
          ? 'Email or password is wrong.'
          : 'Could not sign in. Check your connection and try again.',
      );
      return;
    }
    router.replace(safeNext(params.get('next')));
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div className="space-y-1 text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-slate-900 text-sky-400">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">MacIntake</h1>
        <p className="text-sm text-slate-500">Sign in to manage stock</p>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-600">Email</span>
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-600">Password</span>
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        Sign in
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
