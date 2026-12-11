package server

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	"app/infra/go-mongo/gen/base/file/v1/filev1connect"
	"app/infra/go-mongo/pkg/auth"
	"app/infra/go-mongo/pkg/files"
	"app/infra/go-mongo/pkg/storage"
	"app/infra/go-mongo/pkg/store"
	"connectrpc.com/connect"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/crypto/bcrypt"
)

type Option func(*config)

type config struct {
	authService      *auth.Service
	fileService      *files.Service
	now              func() time.Time
	publicProcedures []string
	connectRoutes    []func(*http.ServeMux, ...connect.HandlerOption)
	httpRoutes       []func(*http.ServeMux)
}

func WithAuthService(svc *auth.Service) Option {
	return func(c *config) { c.authService = svc }
}

func WithFileService(svc *files.Service) Option {
	return func(c *config) { c.fileService = svc }
}

func WithClock(now func() time.Time) Option {
	return func(c *config) { c.now = now }
}

func WithPublicProcedures(procedures ...string) Option {
	return func(c *config) { c.publicProcedures = append(c.publicProcedures, procedures...) }
}

func WithConnectRoutes(register func(*http.ServeMux, ...connect.HandlerOption)) Option {
	return func(c *config) { c.connectRoutes = append(c.connectRoutes, register) }
}

func WithHTTPRoutes(register func(*http.ServeMux)) Option {
	return func(c *config) { c.httpRoutes = append(c.httpRoutes, register) }
}

func NewHandler(
	database store.Store,
	objects storage.Provider,
	codes auth.CodeProvider,
	allowedOrigins []string,
	opts ...Option,
) http.Handler {
	cfg := config{now: time.Now}
	cfg.publicProcedures = append(cfg.publicProcedures, auth.PublicAuthProcedures...)
	for _, opt := range opts {
		opt(&cfg)
	}
	if cfg.authService == nil {
		cfg.authService = auth.NewService(database, codes, auth.WithClock(cfg.now))
	}
	if cfg.fileService == nil {
		cfg.fileService = files.NewService(database, objects)
		cfg.fileService.Now = cfg.now
	}

	authInterceptor := auth.NewInterceptor(database, cfg.now, cfg.publicProcedures...)
	handlerOpts := []connect.HandlerOption{connect.WithInterceptors(authInterceptor)}

	mux := http.NewServeMux()
	path, handler := authv1connect.NewAuthServiceHandler(cfg.authService, handlerOpts...)
	mux.Handle(path, handler)
	path, handler = filev1connect.NewFileServiceHandler(cfg.fileService, handlerOpts...)
	mux.Handle(path, handler)

	for _, register := range cfg.connectRoutes {
		register(mux, handlerOpts...)
	}
	for _, register := range cfg.httpRoutes {
		register(mux)
	}

	mux.HandleFunc("GET /health", func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]string{"status": "ok"})
	})
	return CORS(mux, allowedOrigins)
}

func CORS(next http.Handler, origins []string) http.Handler {
	allowed := map[string]bool{}
	for _, origin := range origins {
		trimmed := strings.TrimSpace(origin)
		if trimmed != "" {
			allowed[trimmed] = true
		}
	}
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		origin := request.Header.Get("Origin")
		if origin != "" && (allowed["*"] || allowed[origin]) {
			writer.Header().Set("Access-Control-Allow-Origin", origin)
			writer.Header().Add("Vary", "Origin")
			writer.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Connect-Protocol-Version, Connect-Timeout-Ms")
			writer.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			writer.Header().Set("Access-Control-Max-Age", "7200")
		}
		if request.Method == http.MethodOptions {
			writer.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(writer, request)
	})
}

func OpenMongoDatabase(ctx context.Context, uri, dbName string) (*mongo.Database, func(), error) {
	client, err := mongo.Connect(options.Client().ApplyURI(uri).SetTimeout(10 * time.Second))
	if err != nil {
		return nil, nil, err
	}
	closeClient := func() { _ = client.Disconnect(context.Background()) }
	if err := client.Ping(ctx, nil); err != nil {
		closeClient()
		return nil, nil, err
	}
	return client.Database(dbName), closeClient, nil
}

func OpenStorageFromEnv(ctx context.Context) (storage.Provider, error) {
	if os.Getenv("STORAGE_DRIVER") != "s3" {
		return storage.NewLocal(Env("LOCAL_STORAGE_DIR", "./data/objects"))
	}
	return storage.NewS3(ctx, storage.S3Config{
		Bucket:    os.Getenv("S3_BUCKET"),
		Region:    Env("S3_REGION", "us-east-1"),
		Endpoint:  os.Getenv("S3_ENDPOINT"),
		AccessKey: os.Getenv("S3_ACCESS_KEY"),
		SecretKey: os.Getenv("S3_SECRET_KEY"),
	})
}

func SeedAdminFromEnv(ctx context.Context, database store.Store) error {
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
	roles := []string{"operations_admin"}
	if configured := strings.TrimSpace(os.Getenv("ADMIN_ROLES")); configured != "" {
		roles = nil
		for _, role := range strings.Split(configured, ",") {
			if trimmed := strings.TrimSpace(role); trimmed != "" {
				roles = append(roles, trimmed)
			}
		}
	}
	idBytes := make([]byte, 16)
	_, _ = rand.Read(idBytes)
	return database.InsertAccount(ctx, store.Account{
		ID:           base64.RawURLEncoding.EncodeToString(idBytes),
		DisplayName:  "Operations",
		Email:        email,
		PasswordHash: string(hash),
		Roles:        roles,
		CreatedAt:    time.Now().UTC(),
	})
}

func Run(ctx context.Context, addr string, handler http.Handler) error {
	httpServer := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = httpServer.Shutdown(shutdownCtx)
	}()
	log.Printf("Connect API listening on %s", httpServer.Addr)
	if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func Env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
