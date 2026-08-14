# ADR-0008 — Background work: heartbeat endpoint first, worker optional

**Status:** accepted · **Date:** 2026-08-14 · **Amends:** spec §9.2's "worker from the first commit"

## Context

The spec's worker is a resident Node process owning the propagation poller. That shape assumes somewhere to keep a process resident — true locally and on a VM, false on serverless/edge hosting where the dashboard will often live. Trusplex must work both locally and hosted, and nothing should *depend* on a long-lived process.

## Decision

Invert the ownership: the **engine owns the work, nothing owns the loop.**

- `engine.jobs.tick()` is the single idempotent unit of background work (DNS propagation checks in this slice; reconciliation and uptime join it later). Overlapping calls coalesce into one in-flight run per process; a cross-process double-tick merely re-reads a due change. The contract is **at-least-once scheduling, never exactly-once** — every job the runner picks up must stay correct under that.
- **`GET|POST /api/heartbeat`** on the web app drives it. Any scheduler works: Vercel/Netlify cron, a GitHub Actions schedule, systemd timers, an uptime pinger. Protected by `TRUSPLEX_HEARTBEAT_TOKEN` (Bearer header or `?token=` for header-less cron services; constant-time compare); without the env var it is open, which is a local-development posture only.
- **`apps/worker` survives as the optional local cron-equivalent**: the same `tick()` on a 15s interval for people running `next dev` who don't want to think about cron. It is a convenience, not a dependency — deleting the process loses nothing but promptness.

## Consequences

- Hosted deployments are two settings: `TRUSPLEX_DATABASE_URL` (ADR-0007) and a cron entry pointing at `/api/heartbeat` with the token. Propagation checks then run wherever the dashboard runs.
- Heartbeat cadence bounds propagation-detection latency (a change checks at most once per `nextCheckAt` window regardless of hammering; a slow cron just detects confirmation later). Every-minute cron is plenty.
- Future job types must keep the at-least-once discipline: state transitions guarded by current-state checks, no side effects that can't tolerate a duplicate run.
- When a job someday genuinely needs residency (uptime probes at second-granularity), that job — not the platform default — justifies the worker again; the spec's §9.2 reasoning stands for that future, and the worker app is already there.
