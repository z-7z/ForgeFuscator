# Deployment Guide

This guide covers deploying the Luau Obfuscator to various platforms. The project is a single Node.js service: `server/http.js` serves the static interface in `web/` (plain HTML/JS/CSS — no npm packages, no build step) and exposes `/api/obfuscate`. The obfuscation toolchain (Luau 0.744 compiler, darklua) is downloaded at setup time with SHA-256 verification via `npm run setup`.

## Requirements

- Node.js 20+
- Linux/macOS hosts need `unzip`
- No npm packages are required to run the server

## Local Run

```bash
npm run setup
npm start          # serves http://127.0.0.1:3000
```

The server binds to loopback only and processes one obfuscation at a time in a worker with a timeout. It is not designed as an open public service; front it with authentication and rate limiting (see the API section below) before any public exposure.

## Railway

`railway.json` is included. Deploy from the GitHub repo; Railway runs:

- Build: `npm run setup` (via `render:build`-equivalent script `railway:start` uses `npm start`)
- Start: `npm start`

Set `PORT` if the platform requires it (Railway injects it automatically).

## Render

- Build command: `npm run setup`  (script `render:build`)
- Start command: `node server/http.js`  (script `render:start`)

## Docker

A `Dockerfile` is included at the repo root:

```bash
docker build -t luau-obfuscator .
docker run -p 3000:3000 luau-obfuscator
```

## Vercel

`vercel-build` runs `npm run setup`. Vercel's serverless model does not fit the long-running local server; use it only for the stateless API handlers under `api/` (`api/health.js`, `api/obfuscate.js`, `api/lease.js`) with `PUBLIC_ORIGIN` and bearer-token auth configured.

## Public API (optional)

When exposing `/api/obfuscate` publicly, configure:

- `API_AUTH_TOKEN` — bearer token required in the `Authorization` header (`server/core/api-auth.js`)
- Rate limiting is built in (`server/core/rate-limit.js`); tune it for your traffic
- `PUBLIC_ORIGIN` — the exact origin allowed for CORS
- `runtimeLease` option — requires a host adapter (`__luau_obfuscator_lease`) and signed lease; not needed for normal use

## Obfuscation options

All options are booleans, validated strictly (`server/core/options.js`):

- `antiTamper` — extra integrity checks (default on)
- `antiHook` — best-effort runtime function checks
- `renameVM` — randomize internal VM field names (default on)
- `hideVM` — load the VM from an authenticated encrypted region (default on)
- `hybrid` — native adapter regions with source fallback
- `controlFlow` — source flattening when eligible
- `runtimeStateChain` — reject replayed/out-of-order regions (default on)
- `lazyRegions` — split large payloads into authenticated regions (default on)
- `sensitiveProfiles` — protect explicit `--!protect` regions
- `runtimeLease` — require a signed lease from a host adapter
- `robloxMode` — avoid loadstring/setfenv/getfenv requirements for Roblox-like hosts
- `compact` — smaller output: fewer padding regions and one shared symbol decoder; encryption strength unchanged

## Troubleshooting

1. **`Missing luau-compile. Run npm run setup`** — run `npm run setup`, or set `LUAU_COMPILE` / `LUAU_RUN` / `DARKLUA` to point at your own binaries.
2. **Port already in use** — set `PORT`.
3. **Obfuscation fails with a syntax error** — the input must be valid Luau; the official compiler is the source of truth.
4. **Hidden VM error E17** — the host has no `loadstring`; disable `hideVM` or use `robloxMode`.

## Security notes

- The server binds to 127.0.0.1 and rejects foreign origins by design.
- Keys live inside the output by design (self-contained execution); never put server secrets in obfuscated LuaU.
- Keep the third-party licenses in `licenses/` when redistributing.
