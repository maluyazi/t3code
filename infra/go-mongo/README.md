# Go + MongoDB infrastructure

On `lefit`, this module serves the common Auth/File contracts and the fitness Booking/Payment/Access contracts. The client applications connect only when an API URL is configured; no local business server is embedded in any client.

## Development without Docker

The workspace scripts supply the development code, signing key and admin account:

```sh
pnpm dev:infra
```

The equivalent direct command on PowerShell is:

```powershell
$env:STORE="memory"
$env:DEVELOPMENT_AUTH_CODE="123456"
$env:ACCESS_SIGNING_SECRET="local-development-signing-key-32bytes"
$env:ADMIN_EMAIL="admin@example.test"
$env:ADMIN_PASSWORD="operations-password"
go run ./cmd/server
```

Memory mode exists for local development and deterministic E2E tests. Production must use MongoDB, a random `ACCESS_SIGNING_SECRET`, an SMS Auth Provider, and a real payment callback Provider. `DevelopmentCodes` is deliberately mandatory and must not be mistaken for SMS delivery. The Mock payment provider accepts simulated outcomes; real providers must never trust a client-side success result.

## MongoDB and storage

```sh
docker compose up --build
```

MongoDB initialization creates account uniqueness, session expiry, idempotency, capacity and history indexes, and records independent base/business schema versions. MongoDB stores no large binary objects. Local disk is the default storage; set `STORAGE_DRIVER=s3` and the `S3_*` variables for an S3-compatible provider.

## Tests

```sh
go test ./...
```

The E2E suite starts real Connect HTTP handlers and uses generated Go clients. It covers authentication, profile/session behavior, files, catalog administration, payments, membership extension, bookings, refund cascading, signed single-use access, failure history and concurrent writes. Live MongoDB and S3 verification requires the corresponding services.

## Code generation

From the repository root, install the pinned generators and regenerate all contracts:

```sh
go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.10
go install connectrpc.com/connect/cmd/protoc-gen-connect-go@v1.19.1
pnpm generate
```

Do not edit `gen/` output by hand.
