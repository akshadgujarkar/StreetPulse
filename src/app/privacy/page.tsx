import Link from 'next/link';
import { DeleteAccountButton } from '@/components/prompts/DeleteAccountButton';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-base leading-relaxed text-slate-800">
      <h1 className="text-2xl font-bold text-slate-950">ParkPulse Privacy Notice</h1>
      <p className="mt-3 text-slate-700">
        ParkPulse is intended for drivers aged <strong>18 and over</strong> in Nagpur, India.
      </p>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">1. What we collect and why</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Location (on your device only):</strong> Used to filter and rank nearby legal
            zones. Discovery requests send only a 6-character geohash area cell (about 1.2 km by
            0.6 km), never your exact coordinates.
          </li>
          <li>
            <strong>Reporting location check:</strong> When you submit a parking report, your
            coordinates are checked inside the database function to confirm you are at the zone and
            are immediately discarded—never stored.
          </li>
          <li>
            <strong>Google sign-in &amp; vehicle choice:</strong> Stored so you can navigate with{' '}
            <em>Go</em>, answer arrival prompts, and share reports with spam limits.
          </li>
          <li>
            <strong>Parked spot pin:</strong> Saved only in your browser&apos;s local storage so
            &ldquo;Walk back to vehicle&rdquo; works without sending your parked spot to any server.
          </li>
        </ul>
      </section>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">2. How long data is kept</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Active &ldquo;heading there&rdquo; intents expire automatically after 15 minutes.</li>
          <li>Raw parking observations are deleted after 30 days.</li>
          <li>
            Aggregated hourly zone counts contain no personal data and are kept to estimate usual
            patterns.
          </li>
        </ul>
      </section>

      <section className="mt-6 space-y-2">
        <h2 className="text-lg font-bold text-slate-950">3. Third-party services</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>OpenFreeMap:</strong> Receives map tile requests for the area you view on the
            map.
          </li>
          <li>
            <strong>Google Maps:</strong> Receives the parking zone coordinates when you tap{' '}
            <em>Go</em> or <em>Walk back to vehicle</em>.
          </li>
        </ul>
      </section>

      <section className="mt-6 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-slate-950">4. Erasure &amp; account deletion</h2>
        <p className="text-sm text-slate-700">
          You can delete your account at any time. Your profile and active intent are deleted
          immediately, and past observations lose their link to your account.
        </p>
        <DeleteAccountButton />
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 py-3 text-base font-semibold text-white"
        >
          Back to map
        </Link>
        <Link
          href="/terms"
          className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-900"
        >
          Terms of use
        </Link>
      </div>
    </main>
  );
}
