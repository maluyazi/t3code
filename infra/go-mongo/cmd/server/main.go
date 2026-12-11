package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"app/infra/go-mongo/gen/lefit/access/v1/accessv1connect"
	"app/infra/go-mongo/gen/lefit/booking/v1/bookingv1connect"
	"app/infra/go-mongo/gen/lefit/payment/v1/paymentv1connect"
	"app/infra/go-mongo/internal/app"
	"app/infra/go-mongo/internal/lefit"
	"app/infra/go-mongo/internal/lefitapi"
	"app/infra/go-mongo/internal/service"
	"app/infra/go-mongo/internal/storage"
	"app/infra/go-mongo/internal/store"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/crypto/bcrypt"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	database, businessData, closeDatabase, err := openStores(ctx)
	if err != nil {
		return err
	}
	defer closeDatabase()
	objects, err := openStorage(ctx)
	if err != nil {
		return err
	}
	if err := seedAdmin(ctx, database); err != nil {
		return err
	}
	code := os.Getenv("DEVELOPMENT_AUTH_CODE")
	if code == "" {
		return errors.New("DEVELOPMENT_AUTH_CODE is required until an SMS Auth Provider is configured")
	}
	accessSecret := os.Getenv("ACCESS_SIGNING_SECRET")
	if len(accessSecret) < 32 {
		return errors.New("ACCESS_SIGNING_SECRET must contain at least 32 characters")
	}
	origins := strings.Split(environment("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"), ",")
	auth := service.NewAuth(database, service.DevelopmentCodes{Code: code}, service.WithDefaultRoles(lefitapi.RoleMember))
	booking := lefitapi.NewBooking(database, businessData)
	payment := lefitapi.NewPayment(database, businessData, lefitapi.MockPayment{})
	access := lefitapi.NewAccess(database, businessData, []byte(accessSecret))
	handler := app.NewHandler(database, objects, service.DevelopmentCodes{Code: code}, origins,
		app.WithAuth(auth),
		app.WithRoutes(func(mux *http.ServeMux) {
			path, route := bookingv1connect.NewBookingServiceHandler(booking)
			mux.Handle(path, route)
			path, route = paymentv1connect.NewPaymentServiceHandler(payment)
			mux.Handle(path, route)
			path, route = accessv1connect.NewAccessServiceHandler(access)
			mux.Handle(path, route)
		}),
	)
	server := &http.Server{Addr: ":" + environment("PORT", "8080"), Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		<-ctx.Done()
		shutdownContext, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownContext)
	}()
	log.Printf("Connect API listening on %s", server.Addr)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func openStores(ctx context.Context) (store.Store, lefit.Database, func(), error) {
	if os.Getenv("STORE") == "memory" {
		return store.NewMemory(), lefit.NewMemoryStore(), func() {}, nil
	}
	client, err := mongo.Connect(options.Client().ApplyURI(environment("MONGO_URI", "mongodb://localhost:27017")).SetTimeout(10 * time.Second))
	if err != nil {
		return nil, nil, nil, err
	}
	closeClient := func() { _ = client.Disconnect(context.Background()) }
	if err := client.Ping(ctx, nil); err != nil {
		closeClient()
		return nil, nil, nil, err
	}
	database := client.Database(environment("MONGO_DATABASE", "app"))
	baseStore := store.NewMongo(database)
	businessStore := lefit.NewMongoStore(database)
	if err := baseStore.EnsureIndexes(ctx); err != nil {
		closeClient()
		return nil, nil, nil, err
	}
	if err := businessStore.EnsureIndexes(ctx); err != nil {
		closeClient()
		return nil, nil, nil, err
	}
	return baseStore, businessStore, closeClient, nil
}

func openStorage(ctx context.Context) (storage.Provider, error) {
	if os.Getenv("STORAGE_DRIVER") != "s3" {
		return storage.NewLocal(environment("LOCAL_STORAGE_DIR", "./data/objects"))
	}
	return storage.NewS3(ctx, storage.S3Config{Bucket: os.Getenv("S3_BUCKET"), Region: environment("S3_REGION", "us-east-1"), Endpoint: os.Getenv("S3_ENDPOINT"), AccessKey: os.Getenv("S3_ACCESS_KEY"), SecretKey: os.Getenv("S3_SECRET_KEY")})
}

func seedAdmin(ctx context.Context, database store.Store) error {
	email := strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_EMAIL")))
	password := os.Getenv("ADMIN_PASSWORD")
	if email == "" && password == "" {
		return nil
	}
	if email == "" || len(password) < 12 {
		return errors.New("ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters must be provided together")
	}
	if _, err := database.AccountByEmail(ctx, email); err == nil {
		return nil
	} else if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	roles := strings.Split(environment("ADMIN_ROLES", "operations_admin"), ",")
	return database.InsertAccount(ctx, store.Account{ID: newID(), DisplayName: environment("ADMIN_NAME", "Operations"), Email: email, PasswordHash: string(hash), Roles: roles, CreatedAt: time.Now().UTC()})
}

func environment(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

var newID = func() string {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(bytes)
}
