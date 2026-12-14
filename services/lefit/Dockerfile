FROM golang:1.25-bookworm AS build
ARG TARGETARCH
WORKDIR /src

RUN ARCH="${TARGETARCH:-$(dpkg --print-architecture)}" \
  && case "$ARCH" in \
       amd64) BUF_ARCH="x86_64" ;; \
       arm64) BUF_ARCH="aarch64" ;; \
       *) echo "unsupported architecture: $ARCH" >&2; exit 1 ;; \
     esac \
  && curl -fsSL "https://github.com/bufbuild/buf/releases/download/v1.61.0/buf-Linux-${BUF_ARCH}" -o /usr/local/bin/buf \
  && chmod +x /usr/local/bin/buf \
  && go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.10 \
  && go install connectrpc.com/connect/cmd/protoc-gen-connect-go@v1.19.1

COPY infra/go-mongo/go.mod infra/go-mongo/go.sum ./infra/go-mongo/
COPY services/lefit/go.mod services/lefit/go.sum ./services/lefit/
WORKDIR /src/services/lefit
RUN go mod download

WORKDIR /src
COPY buf.yaml buf.gen.go.yaml buf.gen.lefit.go.yaml ./
COPY proto ./proto
COPY infra/go-mongo ./infra/go-mongo
COPY services/lefit ./services/lefit

RUN buf generate --template buf.gen.go.yaml \
  && buf generate --template buf.gen.lefit.go.yaml

WORKDIR /src/services/lefit
RUN CGO_ENABLED=0 go build -o /out/lefit-server ./cmd/server

FROM alpine:3.21
RUN apk add --no-cache ca-certificates \
  && adduser -D -u 10001 app \
  && mkdir -p /data/objects \
  && chown -R app:app /data/objects
USER app
WORKDIR /app
ENV LOCAL_STORAGE_DIR=/data/objects
COPY --from=build /out/lefit-server /app/lefit-server
EXPOSE 8080
ENTRYPOINT ["/app/lefit-server"]
