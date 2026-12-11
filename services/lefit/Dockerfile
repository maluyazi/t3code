FROM golang:1.25-alpine AS build
WORKDIR /src
COPY infra/go-mongo ./infra/go-mongo
COPY services/lefit ./services/lefit
WORKDIR /src/services/lefit
RUN go mod download
RUN CGO_ENABLED=0 go build -o /out/lefit-server ./cmd/server

FROM alpine:3.21
RUN adduser -D -u 10001 app
USER app
WORKDIR /app
COPY --from=build /out/lefit-server /app/lefit-server
EXPOSE 8080
ENTRYPOINT ["/app/lefit-server"]
