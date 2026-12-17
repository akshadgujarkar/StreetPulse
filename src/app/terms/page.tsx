import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-base leading-relaxed text-slate-800">
      <h1 className="text-2xl font-bold text-slate-950">ParkPulse Terms of Use</h1>
      <p className="mt-3 text-slate-700">
        By using ParkPulse, you agree to the following terms. This service is for users aged{' '}
        <strong>18 and over</strong>.
      </p>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">1. Estimates only — no guarantee</h2>
        <p>
          ParkPulse estimates the likelihood of finding a parking space using phone-only user
          reports and historical patterns. It cannot hold a space for you or guarantee availability
          when you arrive.
        </p>
      </section>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">2. Road signs and police win</h2>
        <p>
          Traffic notifications, roadworks, temporary restrictions, posted signboards, and Nagpur
          Traffic Police directions always override what is shown in this app. ParkPulse provides
          no guarantee against parking fines, clamping, or towing.
        </p>
      </section>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">3. Safe driving</h2>
        <p>
          Do not use your phone or submit reports while driving. Stop safely before interacting with
          the app.
        </p>
      </section>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">4. Report a wrong zone</h2>
        <p>
          Notice a wrong boundary, changed hours, or a closed stretch?{' '}
          <a
            href="mailto:parkpulse-admin@example.com?subject=Wrong%20parking%20zone%20report"
            className="font-semibold underline text-slate-950"
          >
            Report a wrong zone to the admin
          </a>
          .
        </p>
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 py-3 text-base font-semibold text-white"
        >
          Back to map
        </Link>
        <Link
          href="/privacy"
          className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-900"
        >
          Privacy notice
        </Link>
      </div>
    </main>
  );
}
