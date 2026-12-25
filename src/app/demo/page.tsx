'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { DemoDashboard } from '@/components/simulation/DemoDashboard';
import {
  getServerSimSnapshot,
  readSimState,
  stepTrafficSimTick,
  subscribeSimState,
} from '@/lib/simulation/simClientStore';

const emptySubscribe = () => () => {};

export default function DemoPage() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const simState = useSyncExternalStore(
    subscribeSimState,
    readSimState,
    getServerSimSnapshot,
  );

  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      stepTrafficSimTick(1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hydrated]);

  if (!hydrated) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#f4f7fb] p-4">
        <p className="text-base font-medium text-slate-700">Loading ParkPulse Demo…</p>
      </main>
    );
  }

  return <DemoDashboard simState={simState} />;
}
