# ParkPulse — Software-Only Parking Chance Estimator (Simulated)

ParkPulse estimates the **chance of finding parking per lane** in a busy commercial area (**Sitabuldi, Nagpur**) using **software only**: no IoT sensors, no cameras, no parking attendants, and no slot booking or slot-level claims.

> **Important:** All lane occupancy, driver arrivals, events, and estimates in this demo are **SIMULATED**. ParkPulse never guarantees a free space; drivers must always follow road signs and local traffic regulations.

---

## Architecture

1. **8-Lane Dataset (`src/lib/simulation/nagpurLanes.ts`)**
   - 8 on-street lanes across central Sitabuldi, Nagpur.
   - Each lane defines `id`, `name`, `coordinates` (`center` + closed curb polygon), `capacity`, and 24-hour `usualOccupancy` curves (`0` to `1`) for `weekday`, `weekend`, and `event` days.

2. **Pure Estimation Engine (`src/lib/availability/estimator.ts`)**
   - Pure function (`estimateLaneAvailability`) that **never reads true occupancy**.
   - Starts from the lane's hourly `usualOccupancy` for the active day profile.
   - Applies app-user events (`PARKED` raises occupancy, `LEFT` lowers it, repeated `PASSED_WITHOUT_PARKING` pushes occupancy toward full).
   - Event effects decay exponentially back toward `usualOccupancy` with a configurable half-life (default **10 minutes**).
   - Outputs per lane: `estimatedFreeSpaces`, `chanceOfParking` (`0`–`100%`), `state` (`LIKELY` green / `UNCERTAIN` amber / `UNLIKELY` red), `confidence` (`low` / `medium` / `high` from event count & recency), and `lastUpdatedMs`.

3. **Seeded Traffic Simulator (`src/lib/simulation/trafficSim.ts`)**
   - Deterministic `mulberry32` PRNG (`seed`, default `20261225`) advancing virtual driver arrivals, parking stays, departures, and rush-hour peaks.
   - Tracks **TRUE occupancy** internally (isolated from the estimation engine).
   - Configurable app-user adoption share (**5% to 50%**, default **20%**); only app users emit `PARKED`, `LEFT`, and `PASSED_WITHOUT_PARKING`, with **5% wrong/noisy events**.
   - Supports **Pause / Resume**, **1x / 10x / 60x** speeds, day type switching (`weekday` / `weekend` / `event`), and scenario triggers (**Rush hour**, **Local event**, **Non-app flood on one lane**).

4. **Driver Screen & Demo Screen (`src/components/ParkPulseApp.tsx`, `src/components/simulation/DemoDashboard.tsx`)**
   - **Driver Screen (`/`)**: MapLibre GL map + ranked lane list with Green (`Likely`), Amber (`Uncertain`), Red (`Unlikely`), confidence, last updated time, and best-lane recommendation near a destination by chance and walking distance.
   - **Demo Screen (`Demo` tab or `/demo`)**: Side-by-side **Actual (TRUE)** vs **Estimated (Blind Engine)** per lane, adoption slider (`5%–50%`), live accuracy (% of checks correctly predicting whether a lane has `>= 1` free space), **Usual occupancy alone** baseline accuracy, simulation playback/seed controls, and scenario trigger buttons.

5. **Optional Database & Realtime Layer (`supabase/migrations/`, `src/lib/supabase/realtime.ts`)**
   - Runs locally out-of-the-box without external credentials.
   - Includes optional Supabase Postgres + PostGIS schema (`0001_init.sql`, `0003_lane_chance_sim.sql`) and optional Supabase Realtime subscription (`subscribeOptionalLaneEvents`) when `.env.local` is configured.

---

## How to Run

### Prerequisites
- Node.js 20.9+ (tested on Node `22.18.0`)
- npm

### Install & Start
```bash
npm install
npm run dev
```
Open `http://localhost:3000` for the Driver screen, or switch to the **Demo** tab (`http://localhost:3000/demo`) to inspect live truth vs estimator accuracy.

### Verification Commands
```bash
npm run typecheck   # Next typegen + TypeScript check
npm run lint        # ESLint
npm test            # Vitest unit tests (estimator, simulator, ranking, APIs)
npm run build       # Production Next.js build
npm run test:e2e    # Playwright end-to-end tests
```

### Optional Supabase Setup
Copy `.env.local.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. If left blank, the app runs seamlessly with the in-browser seeded simulator and API fallback.

---

## Measured Accuracy (Seed `20261225`, 12-Hour Simulation, 5,760 Checks)

Measured via `runAdoptionBenchmark()` over 720 simulated minutes (including a mid-day rush hour surge and a non-app single-lane flood) with 5% wrong events:

| App Adoption | Engine Accuracy | Usual Occupancy Alone | App Events Lift |
|---|---|---|---|
| **5%** | **78.7%** | 78.6% | +0.1% |
| **20%** | **77.7%** | 75.9% | +1.8% |
| **50%** | **81.1%** | 74.8% | +6.3% |

*(At low 5% adoption, events are sparse so the engine stays close to the usual-pattern baseline. At 20% and 50% adoption, app-user events detect real-time surges and full lanes that static hourly curves miss.)*

---

## Limitations & Future Work

- **Simulated Data Only:** Traffic flows, true occupancies, and historical curves are simulated for demonstration; they have not been calibrated against live field counts.
- **No Guarantees / No Slot Booking:** Outputs are lane-level probabilities (`0–100%`), never reserved or guaranteed spaces.
- **Adoption & Noise Sensitivity:** Estimation accuracy depends on the share of drivers using the app and degrades when non-app traffic suddenly fills a lane without app drivers passing by.
- **Future Mobile App Requirement:** **Automatic park and leave detection on real phones is future work needing a native mobile app** (using OS activity recognition, Bluetooth car-disconnect, and background geofencing, which web browsers cannot reliably perform).
