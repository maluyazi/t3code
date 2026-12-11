# Optional Go + MongoDB infrastructure

This module is not started by the client applications. Enable it by setting `VITE_API_URL` (Web/Desktop) or `EXPO_PUBLIC_API_URL` (Expo) to its Connect HTTP origin.

```sh
# Real MongoDB and local object storage
docker compose up --build

# Or run without Docker for API development and tests
STORE=memory DEVELOPMENT_AUTH_CODE=123456 go run ./cmd/server
```

`DEVELOPMENT_AUTH_CODE` is intentionally mandatory. Production must replace `DevelopmentCodes` with an SMS authentication provider rather than silently treating development codes as real delivery. Set `STORAGE_DRIVER=s3` and the `S3_*` variables for S3-compatible object storage. MongoDB never stores file contents.

Run `go test ./...` for unit and HTTP end-to-end coverage. The E2E suite starts the real Connect handlers over `httptest`, uses generated Go clients, and covers login, session restoration, profile updates, idempotent upload, file reads, pagination and logout revocation.
