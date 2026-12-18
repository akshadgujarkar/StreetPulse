'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';

interface SignInSheetProps {
  open: boolean;
  reason?: string | null;
  onSignIn: () => Promise<string | null>;
  onClose: () => void;
}

export function SignInSheet({ open, reason, onSignIn, onClose }: SignInSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const swipeDown = useSheetSwipeDown(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setError(null);
      setSubmitting(false);
      closeRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  const handleGoogle = async () => {
    setSubmitting(true);
    setError(null);
    const err = await onSignIn();
    if (err) {
      setError(err);
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="signin-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-md rounded-t-2xl border border-slate-200 bg-white px-5 pt-2 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-2xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />
      <div className="flex items-start justify-between gap-3">
        <h1 id="signin-title" className="text-xl font-bold text-slate-950">
          Sign in to continue
        </h1>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="min-h-12 min-w-12 rounded-xl border border-slate-300 px-3 text-base font-medium text-slate-800 hover:bg-slate-100"
        >
          Close
        </button>
      </div>

      <p className="mt-2 text-base text-slate-700">
        {reason ||
          'Sign in with Google to use Go navigation, answer arrival prompts, and share parking reports.'}
      </p>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={submitting}
        onClick={handleGoogle}
        className="mt-4 min-h-12 w-full rounded-xl bg-slate-950 px-4 py-3 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
      >
        {submitting ? 'Opening Google sign-in…' : 'Continue with Google'}
      </button>

      <p className="mt-3 text-sm text-slate-600">
        For drivers aged 18 and over.{' '}
        <Link href="/privacy" className="underline font-medium text-slate-900">
          Privacy notice
        </Link>
        .
      </p>
    </dialog>
  );
}
