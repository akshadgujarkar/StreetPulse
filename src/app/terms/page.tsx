import Image from 'next/image';
import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="min-h-dvh bg-[#f4f7fb] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Image src="/header-pin.svg" alt="" width={24} height={28} className="h-7 w-6 object-contain" />
            <span className="text-base font-extrabold tracking-tight text-slate-950">ParkPulse</span>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            ← Back to map
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8 text-base leading-relaxed text-slate-800">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
            ParkPulse Terms of Use
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            By using ParkPulse, you agree to the following terms. This service is for users aged{' '}
            <strong>18 and over</strong>.
          </p>

          <section className="mt-6 space-y-2">
            <h2 className="text-base font-extrabold text-slate-950">1. Estimates only — no guarantee</h2>
            <p className="text-sm leading-relaxed text-slate-700">
              ParkPulse estimates the likelihood of finding a parking space using phone-only user
              reports and historical patterns. It cannot hold a space for you or guarantee availability
              when you arrive.
            </p>
          </section>

          <section className="mt-6 space-y-2">
            <h2 className="text-base font-extrabold text-slate-950">2. Road signs and police win</h2>
            <p className="text-sm leading-relaxed text-slate-700">
              Traffic notifications, roadworks, temporary restrictions, posted signboards, and Nagpur
              Traffic Police directions always override what is shown in this app. ParkPulse provides
              no guarantee against parking fines, clamping, or towing.
            </p>
          </section>

          <section className="mt-6 space-y-2">
            <h2 className="text-base font-extrabold text-slate-950">3. Safe driving</h2>
            <p className="text-sm leading-relaxed text-slate-700">
              Do not use your phone or submit reports while driving. Stop safely before interacting with
              the app.
            </p>
          </section>

          <section className="mt-6 space-y-2">
            <h2 className="text-base font-extrabold text-slate-950">4. Report a wrong zone</h2>
            <p className="text-sm leading-relaxed text-slate-700">
              Notice a wrong boundary, changed hours, or a closed stretch?{' '}
              <a
                href="mailto:parkpulse-admin@example.com?subject=Wrong%20parking%20zone%20report"
                className="font-bold text-slate-950 underline underline-offset-2 hover:text-emerald-700"
              >
                Report a wrong zone to the admin
              </a>
              .
            </p>
          </section>

          <div className="mt-7 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              Back to map
            </Link>
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-50"
            >
              Privacy notice
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
