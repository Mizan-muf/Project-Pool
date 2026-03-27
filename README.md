# 8-B Pool Monorepo Starter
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

