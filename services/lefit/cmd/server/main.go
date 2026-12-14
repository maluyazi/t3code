package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"app/infra/go-mongo/pkg/auth"
	"app/infra/go-mongo/pkg/server"
	basestore "app/infra/go-mongo/pkg/store"
	"app/services/lefit/gen/lefit/access/v1/accessv1connect"
	"app/services/lefit/gen/lefit/booking/v1/bookingv1connect"
	"app/services/lefit/gen/lefit/payment/v1/paymentv1connect"
	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/repository/memory"
	mongorepo "app/services/lefit/internal/repository/mongo"
	"app/services/lefit/internal/service"
	connectapi "app/services/lefit/internal/transport/connect"
	httpapi "app/services/lefit/internal/transport/http"
	"connectrpc.com/connect"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	accounts, uow, closeDB, err := openStores(ctx)
	if err != nil {
		return err
	}
	defer closeDB()

	objects, err := server.OpenStorageFromEnv(ctx)
	if err != nil {
		return err
	}
	if err := server.SeedAdminFromEnv(ctx, accounts); err != nil {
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

	paymentProvider := openPaymentProvider()
	bookingSvc := service.NewBookingService(uow)
	paymentSvc := service.NewPaymentService(uow, paymentProvider)
	accessSvc := service.NewAccessService(accounts, uow, []byte(accessSecret))

	authSvc := auth.NewService(accounts, auth.DevelopmentCodes{Code: code}, auth.WithDefaultRoles(domain.RoleMember))
	origins := strings.Split(server.Env("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,app://local"), ",")

	handler := server.NewHandler(
		accounts,
		objects,
		nil,
		origins,
		server.WithAuthService(authSvc),
		server.WithConnectRoutes(func(mux *http.ServeMux, opts ...connect.HandlerOption) {
			path, route := bookingv1connect.NewBookingServiceHandler(connectapi.NewBookingHandler(bookingSvc), opts...)
			mux.Handle(path, route)
			path, route = paymentv1connect.NewPaymentServiceHandler(connectapi.NewPaymentHandler(paymentSvc), opts...)
			mux.Handle(path, route)
			path, route = accessv1connect.NewAccessServiceHandler(connectapi.NewAccessHandler(accessSvc), opts...)
			mux.Handle(path, route)
		}),
		server.WithHTTPRoutes(func(mux *http.ServeMux) {
			httpapi.RegisterPaymentWebhooks(mux, paymentSvc)
		}),
	)
	return server.Run(ctx, ":"+server.Env("PORT", "8080"), handler)
}

func openStores(ctx context.Context) (basestore.Store, domain.UnitOfWork, func(), error) {
	if os.Getenv("STORE") == "memory" {
		return basestore.NewMemory(), memory.NewStore(), func() {}, nil
	}
	db, closeClient, err := server.OpenMongoDatabase(
		ctx,
		server.Env("MONGO_URI", "mongodb://localhost:27017/?replicaSet=rs0&directConnection=true"),
		server.Env("MONGO_DATABASE", "lefit"),
	)
	if err != nil {
		return nil, nil, nil, err
	}
	baseMongo := basestore.NewMongo(db)
	if err := baseMongo.EnsureIndexes(ctx); err != nil {
		closeClient()
		return nil, nil, nil, err
	}
	lefitMongo := mongorepo.NewStore(db)
	if err := lefitMongo.EnsureIndexes(ctx); err != nil {
		closeClient()
		return nil, nil, nil, err
	}
	return baseMongo, lefitMongo, closeClient, nil
}

func openPaymentProvider() service.PaymentProvider {
	switch strings.ToLower(strings.TrimSpace(server.Env("PAYMENT_PROVIDER", "mock"))) {
	case "mock":
		return service.MockPaymentProvider{WebhookSecret: os.Getenv("MOCK_WEBHOOK_SECRET")}
	case "wechat":
		return service.UnconfiguredPaymentProvider{ProviderName: "wechat"}
	default:
		return service.UnconfiguredPaymentProvider{ProviderName: os.Getenv("PAYMENT_PROVIDER")}
	}
}
