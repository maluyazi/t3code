# Pace Fitness (`lefit`)

A multi-platform studio booking example built on the `base` branch. The product uses original copy and the name Pace Fitness; it does not include Lefit branding, images, or private data.

## Run locally

Requires Node 22.12+, pnpm 12, and Go 1.25. The default development command starts the real Connect API with an isolated in-memory store, plus the Web app. No Docker or MongoDB is needed for this mode.

```sh
pnpm install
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
docker compose -f infra/go-mongo/compose.yaml up --build
VITE_API_URL=http://localhost:8080 pnpm dev:web
```

MongoDB stores accounts, hashed sessions, business records, and file metadata. Local disk is the default object store; `STORAGE_DRIVER=s3` enables the S3-compatible adapter. See `infra/go-mongo/.env.example` for signing, CORS, storage, and admin configuration.

## Verify

```sh
pnpm check          # formatting, Buf lint, TypeScript and unit tests
pnpm test:e2e      # real Go Connect API + Web journey + Electron session restore
pnpm test:mobile   # Android and iOS Hermes production bundles
pnpm build         # production Web assets used by Desktop
```

The Web E2E uses separate admin/member browser contexts to create catalog data, buy a card, book a class, verify and replay a dynamic pass, refund the order, and inspect retained history. Go E2E additionally covers capacity races, concurrent idempotency, overlapping sessions, role permissions, cancellation rules, file storage, and refund-triggered access denial. MongoDB/S3 live integration requires Docker or service credentials; the default E2E store is in memory.

## Contracts and branches

Protobuf sources are in `proto/base` and `proto/lefit`. Generated Go and TypeScript code is committed for reproducible installs but must never be edited manually. After installing the pinned Go plugins listed in `infra/go-mongo/README.md`, run `pnpm generate`.

`base` owns generic shells, Auth, settings, common contracts, and optional infrastructure. `lefit` owns all fitness protocols, domain rules, and UI. Generic improvements may be backported individually to `base`; the whole business branch is never merged back.
