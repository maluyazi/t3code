package app

import (
	"encoding/json"
	"net/http"
	"strings"

	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	"app/infra/go-mongo/gen/base/file/v1/filev1connect"
	"app/infra/go-mongo/internal/service"
	"app/infra/go-mongo/internal/storage"
	"app/infra/go-mongo/internal/store"
)

type Option func(*options)
type options struct {
	auth   *service.Auth
	routes []func(*http.ServeMux)
}

func WithAuth(auth *service.Auth) Option {
	return func(options *options) { options.auth = auth }
}

func WithRoutes(register func(*http.ServeMux)) Option {
	return func(options *options) { options.routes = append(options.routes, register) }
}

func NewHandler(database store.Store, objects storage.Provider, codes service.CodeProvider, allowedOrigins []string, optionValues ...Option) http.Handler {
	settings := options{}
	for _, option := range optionValues {
		option(&settings)
	}
	if settings.auth == nil {
		settings.auth = service.NewAuth(database, codes)
	}
	mux := http.NewServeMux()
	path, handler := authv1connect.NewAuthServiceHandler(settings.auth)
	mux.Handle(path, handler)
	path, handler = filev1connect.NewFileServiceHandler(service.NewFiles(database, objects))
	mux.Handle(path, handler)
	for _, register := range settings.routes {
		register(mux)
	}
	mux.HandleFunc("GET /health", func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]string{"status": "ok"})
	})
	return cors(mux, allowedOrigins)
}

func cors(next http.Handler, origins []string) http.Handler {
	allowed := map[string]bool{}
	for _, origin := range origins {
		allowed[strings.TrimSpace(origin)] = true
	}
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		origin := request.Header.Get("Origin")
		if allowed["*"] || allowed[origin] {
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
