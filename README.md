# 8-B Pool Monorepo Starter

This repository is initialized from your process flow with a shared TypeScript core.

## Structure

- `packages/common`: Shared physics/rules/types/constants
- `apps/server`: Node + Colyseus authoritative server
- `apps/client`: Vite + PixiJS renderer

## Quick start

```bash
npm install
npm run dev:server
npm run dev:client
```

## Collision testing

```bash
npm run test:collision
```

This runs a headless check for:
- cue-ball to object-ball collision transfer
- cue-ball cushion bounce response

## Rules testing

```bash
npm run test:rules
```

This validates:
- open-table solid/stripe assignment
- scratch foul turn switching
- early 8-ball loss handling

## Current phase status

- Phase 1 scaffolded
- Phase 2 started: headless `simulateShot()` now includes sub-stepped movement, ball-ball collisions, cushion collisions, pocket capture, and spin/friction dynamics
- Phase 3 started: authoritative turn resolution now processes shot telemetry for assignments, break validation, fouls, and 8-ball win/loss
- Phase 4 started: Pixi client now replays timestamp snapshots with interpolation (click-to-shoot demo playback loop)
- Phase 5 started: ball-in-hand placement checks, hold-to-charge shot power, spin sliders, and ghost-ball/path aim assist
