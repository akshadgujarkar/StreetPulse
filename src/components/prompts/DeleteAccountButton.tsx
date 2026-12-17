'use client';

import { useEffect, useRef, useState } from 'react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export function DeleteAccountButton() {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    try {
      const supabase = getBrowserSupabaseClient();
      supabase.auth.getSession().then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session?.user));
      });
    } catch {
      // Public env not configured
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleConfirmDelete = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setMessage('Please sign in first to delete your account.');
        setBusy(false);
        setOpen(false);
        return;
      }

      const res = await fetch('/api/me', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setMessage('Could not delete account. Please try again.');
        setBusy(false);
        setOpen(false);
        return;
      }

      await supabase.auth.signOut();
      try {
        localStorage.removeItem('parkpulse:vehicle:v1');
        localStorage.removeItem('parkpulse:active-intent:v1');
        localStorage.removeItem('parkpulse:parked-spot:v1');
        localStorage.removeItem('parkpulse:offline-reports:v1');
        localStorage.removeItem('parkpulse:zones-cache:v1');
      } catch {
        // Ignore storage errors
      }
      setSignedIn(false);
      setOpen(false);
      setMessage('Your account and profile have been deleted.');
    } catch {
      setMessage('Could not delete account. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {signedIn ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-12 rounded-xl border-2 border-rose-700 bg-rose-50 px-4 py-2.5 text-base font-semibold text-rose-900"
        >
          Delete my account
        </button>
      ) : (
        <p className="text-sm text-slate-600">
          Sign in on the home map first if you want to delete an existing account.
        </p>
      )}

      {message && (
        <p role="status" className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-900">
          {message}
        </p>
      )}

      <dialog
        ref={dialogRef}
        closedby="any"
        onClose={() => setOpen(false)}
        aria-labelledby="delete-account-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
      >
        <h2 id="delete-account-title" className="text-xl font-bold text-slate-950">
          Delete your account?
        </h2>
        <p className="mt-2 text-base text-slate-700">
          This permanently removes your login, profile, and active intent. Any past zone reports lose
          their link to your account.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirmDelete()}
            className="min-h-12 rounded-xl bg-rose-700 px-4 text-base font-semibold text-white disabled:opacity-60"
          >
            {busy ? 'Deleting…' : 'Delete account'}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setOpen(false)}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900"
          >
            Cancel
          </button>
        </div>
      </dialog>
    </div>
  );
}
