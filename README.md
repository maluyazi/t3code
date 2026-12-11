# Multi-platform App Foundation

A clean application foundation for React Web, Electron Desktop, and Expo Mobile. The `base` branch contains no business domain. Product branches such as `lefit` synchronize from `base`; business branches are never merged back wholesale.

## Run

Requires Node 22.12+ and pnpm 12.

```sh
pnpm install
pnpm generate      # generates ignored TS/Go Protobuf & Connect stubs
pnpm dev:web       # Mock Auth, no backend required
pnpm dev:desktop   # shared Web UI in the Electron shell
pnpm dev:mobile    # Expo; use an emulator or a physical device
```

Mock phone login accepts any valid mainland-China phone shape and code `123456`. Password demo: `demo@example.test` / `demo1234`. Expo and Desktop use secure platform session storage; browser sessions use session storage.

## Optional real infrastructure

Go 1.25 is required for local execution. Docker is only needed for the Compose stack.

```sh
docker compose -f infra/go-mongo/compose.yaml up --build
VITE_API_URL=http://localhost:8080 pnpm dev:web
```

API sources live in `proto/`. Generated files under `packages/api/src/gen/`, `infra/go-mongo/gen/`, and `services/*/gen/` are gitignored and generated automatically in CI (`.github/workflows/ci.yml`). Locally, install the Go generator tools once and run `pnpm generate`:

```sh
go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.10
go install connectrpc.com/connect/cmd/protoc-gen-connect-go@v1.19.1
pnpm generate
```

## Verify

```sh
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm --dir infra/go-mongo test:e2e
```

Browser E2E uses Playwright Chromium (`pnpm --filter @app/web exec playwright install chromium` on a new machine). Go E2E starts real Connect HTTP handlers with the generated clients and a deterministic memory store. MongoDB and S3 are deployment adapters; their live service verification requires Docker or corresponding cloud credentials.

## Branch boundary

- `base`: application shells, shared state, common contracts, optional generic infrastructure.
- `lefit`: fitness product UI, domain rules and domain protocols on top of `base`.

Use `git diff base...lefit -- proto/base packages/app-core/src/auth.ts` when reviewing business changes to common code. Generic improvements are ported deliberately, never by merging an entire product branch into `base`.
