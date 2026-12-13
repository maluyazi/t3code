# Pace Fitness (`lefit`)

A multi-platform studio booking example built on the `base` branch. The product uses original copy and the name Pace Fitness; it does not include Lefit branding, images, or private data.

## Run locally

Requires Node 22.12+, pnpm 12, and Go 1.25. After installing the pinned Go codegen plugins (`protoc-gen-go@v1.36.10` and `protoc-gen-connect-go@v1.19.1`), generate Protobuf/Connect stubs once before running locally:

```sh
pnpm install
pnpm generate
pnpm dev
```

Open `http://localhost:5173`.

- Member: any valid mainland-China phone shape and code `123456`.
- Operations Admin: `admin@example.test` / `operations-password`.
- Payments use the explicitly named Mock provider. No real charge or WeChat success is simulated.

```sh
pnpm dev:desktop  # Go API + shared React UI in Electron
pnpm dev:mobile   # Go API + Expo
```

Android emulators call `10.0.2.2:8080`. For a physical device or another remote target, set `EXPO_PUBLIC_API_URL=http://<host>:8080`. Web and Desktop can use `VITE_API_URL`. Never use development credentials in production.

## MongoDB and object storage

```sh
pnpm generate
docker compose -f services/lefit/compose.yaml up --build
VITE_API_URL=http://localhost:8080 pnpm dev:web
```

MongoDB runs as a single-node replica set (`rs0`) for multi-document transactions. Local disk is the default object store; `STORAGE_DRIVER=s3` enables the S3-compatible adapter.

## Verify

```sh
pnpm generate       # generate gitignored TS/Go Protobuf & Connect code
pnpm check          # formatting, Buf STANDARD lint, TypeScript and unit tests
pnpm test:go        # Go E2E suites for infra/go-mongo and services/lefit
pnpm test:e2e       # real Go Connect API + Web journey + Electron session restore
pnpm test:mobile    # Android and iOS Hermes production bundles
pnpm build          # production Web assets used by Desktop
```

## Contracts and branches

Protobuf sources live in `proto/base` and `proto/lefit`. All generated files (`packages/api/src/gen/`, `infra/go-mongo/gen/`, `services/*/gen/`) are excluded from Git via `.gitignore` and generated automatically in CI (`.github/workflows/ci.yml`).

`base` owns generic shells, Auth, settings, common contracts, and reusable infrastructure (`infra/go-mongo`). `lefit` owns fitness protocols (`proto/lefit`), business core (`packages/lefit-core`), backend service (`services/lefit`), and UI (`apps/*/src/app.config.tsx`). Generic improvements flow one-way from `base` into business branches.

## Cloud deployment

Production deployment architecture, console links, environment variables, and automatic CI/CD details for the `lefit` branch are documented in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).
