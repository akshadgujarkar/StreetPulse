import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-base leading-relaxed text-slate-800">
      <h1 className="text-2xl font-bold text-slate-950">ParkPulse Privacy Notice</h1>
      <p className="mt-4">
        ParkPulse helps drivers aged 18 and over find verified legal parking in Nagpur using
        phone-only estimates.
      </p>
      <section className="mt-6 space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Location privacy</h2>
        <p>
          Your GPS coordinates stay on your phone to rank nearby zones. Discovery requests send
          only a 6-character geohash area cell (about 1.2 km by 0.6 km), never your exact position.
        </p>
        <p>
          Map tiles are loaded from OpenFreeMap, which sees the map area being viewed.
        </p>
      </section>
      <div className="mt-8">
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 py-3 text-base font-semibold text-white"
        >
          Back to map
        </Link>
      </div>
    </main>
  );
}
