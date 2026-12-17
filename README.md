# ParkPulse build kit

Specification and starter code for building ParkPulse with Google Antigravity.
ParkPulse suggests **legal** parking around a driver or their destination in Nagpur, using **only phones**: no cameras, sensors or other hardware.

## What is inside

| Path | What it is |
|---|---|
| `AGENTS.md` | Always-on instructions for the agent |
| `.agents/rules/` | Extra rules loaded for matching files |
| `docs/01-analysis.md` | Review of the original design and what changed |
| `docs/02-requirements.md` | Scope, user journeys, acceptance criteria |
| `docs/03-architecture.md` | System design and decisions |
| `docs/04-availability-engine.md` | How availability is estimated without hardware |
| `docs/05-database.md` | Data model (SQL is in `supabase/migrations/`) |
| `docs/06-api.md` | Endpoints and database functions |
| `docs/07-frontend-ux.md` | Screens, states, safety |
| `docs/08-security-privacy.md` | Abuse, access control, privacy |
| `docs/09-zone-survey.md` | How to collect real parking zones |
| `docs/10-testing-deployment.md` | Tests, deployment, operations, pilot |
| `docs/11-build-plan.md` | **Milestones with prompts to paste into Antigravity** |
| `supabase/migrations/0001_init.sql` | Database schema |
| `src/lib/availability/` | Availability estimator and its tests |

## Start here

1. Unzip and open the `parkpulse-kit` folder as a workspace in Antigravity. Check that hidden folders were kept (`.agents`).
2. Create free accounts: Supabase (database, login), Vercel or another host, Google Cloud (OAuth client only).
3. Read `docs/01-analysis.md` once. It explains where this design differs from your original.
4. Open `docs/11-build-plan.md` and run one milestone at a time. Review and commit after each.

## What has been checked

- The SQL migration ran on PostgreSQL 16 with PostGIS, with a stand-in for Supabase's `auth` schema and roles. Location check, rate limit, duplicate handling and permission denials behaved as expected. It has **not** been run on a real Supabase project.
- The estimator's scenarios were run and give the states described in `docs/04`.
- The app itself is not built yet. That is what the milestones are for.
