import fs from 'node:fs';
import { replayCalibration, type ReplayEvent } from '../src/lib/availability/calibration.ts';

const filePath = process.argv[2];
if (!filePath) {
  console.error('Usage: node scripts/replay-calibration.ts <exported-observations.json>');
  process.exit(1);
}

const raw = fs.readFileSync(filePath, 'utf8');
const events = JSON.parse(raw) as ReplayEvent[];
const summary = replayCalibration(events);

console.log(`Evaluated arrival events: ${summary.evaluatedCount}`);
console.log(`Brier score: ${summary.brierScore ?? 'N/A'}`);
console.table(summary.buckets);
