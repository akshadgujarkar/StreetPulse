'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = getBrowserSupabaseClient();

    async function completeAuth() {
      const url = new URL(window.location.href);
      const errDesc = url.searchParams.get('error_description');
      if (errDesc) {
        if (active) setErrorMessage(errDesc);
        return;
      }

      const code = url.searchParams.get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          if (active) setErrorMessage(error.message);
          return;
        }
      } else {
        await supabase.auth.getSession();
      }

      if (active) {
        router.replace('/');
      }
    }

    void completeAuth();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 p-6 text-center">
      {errorMessage ? (
        <div className="max-w-sm rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
          <h1 className="text-xl font-bold text-slate-950">Sign-in could not finish</h1>
          <p className="mt-2 text-base text-slate-700">{errorMessage}</p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-5 text-base font-semibold text-white"
          >
            Back to map
          </Link>
        </div>
      ) : (
        <p className="text-base font-medium text-slate-800">Finishing sign-in…</p>
      )}
    </main>
  );
}
