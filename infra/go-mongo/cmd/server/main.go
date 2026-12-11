package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"app/infra/go-mongo/pkg/auth"
	"app/infra/go-mongo/pkg/server"
	"app/infra/go-mongo/pkg/store"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	database, closeDB, err := openStore(ctx)
	if err != nil {
		return err
	}
	defer closeDB()

	objects, err := server.OpenStorageFromEnv(ctx)
	if err != nil {
		return err
	}
	if err := server.SeedAdminFromEnv(ctx, database); err != nil {
		return err
	}
	code := os.Getenv("DEVELOPMENT_AUTH_CODE")
	if code == "" {
		return errors.New("DEVELOPMENT_AUTH_CODE is required until an SMS Auth Provider is configured")
	}
	origins := strings.Split(server.Env("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,app://local"), ",")
	handler := server.NewHandler(database, objects, auth.DevelopmentCodes{Code: code}, origins)
	return server.Run(ctx, ":"+server.Env("PORT", "8080"), handler)
}

func openStore(ctx context.Context) (store.Store, func(), error) {
	if os.Getenv("STORE") == "memory" {
		return store.NewMemory(), func() {}, nil
	}
	db, closeClient, err := server.OpenMongoDatabase(
		ctx,
		server.Env("MONGO_URI", "mongodb://localhost:27017/?replicaSet=rs0&directConnection=true"),
		server.Env("MONGO_DATABASE", "app"),
	)
	if err != nil {
		return nil, nil, err
	}
	mongoStore := store.NewMongo(db)
	if err := mongoStore.EnsureIndexes(ctx); err != nil {
		closeClient()
		return nil, nil, err
	}
	return mongoStore, closeClient, nil
}
