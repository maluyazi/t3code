package auth

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"app/infra/go-mongo/pkg/store"
	"connectrpc.com/connect"
)

type Principal struct {
	Account   store.Account
	Token     string
	TokenHash string
	ExpiresAt time.Time
}

type principalKey struct{}

func WithPrincipal(ctx context.Context, principal Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, principal)
}

func PrincipalFromContext(ctx context.Context) (Principal, bool) {
	principal, ok := ctx.Value(principalKey{}).(Principal)
	return principal, ok
}

func RequirePrincipal(ctx context.Context) (Principal, error) {
	principal, ok := PrincipalFromContext(ctx)
	if !ok {
		return Principal{}, connect.NewError(connect.CodeUnauthenticated, errors.New("missing authentication context"))
	}
	return principal, nil
}

func RequireRole(ctx context.Context, role string) (store.Account, error) {
	principal, err := RequirePrincipal(ctx)
	if err != nil {
		return store.Account{}, err
	}
	if !slices.Contains(principal.Account.Roles, role) {
		return store.Account{}, connect.NewError(connect.CodePermissionDenied, fmt.Errorf("%s role required", role))
	}
	return principal.Account, nil
}

func RequireAnyRole(ctx context.Context, roles ...string) (store.Account, error) {
	principal, err := RequirePrincipal(ctx)
	if err != nil {
		return store.Account{}, err
	}
	for _, role := range roles {
		if slices.Contains(principal.Account.Roles, role) {
			return principal.Account, nil
		}
	}
	return store.Account{}, connect.NewError(connect.CodePermissionDenied, errors.New("required role not assigned"))
}

// PublicAuthProcedures are authentication RPCs that do not require a bearer token.
var PublicAuthProcedures = []string{
	"/base.auth.v1.AuthService/SendPhoneCode",
	"/base.auth.v1.AuthService/SignInWithPhone",
	"/base.auth.v1.AuthService/SignInWithPassword",
}

// NewInterceptor builds a Connect interceptor that authenticates bearer tokens
// for every procedure not listed in publicProcedures and attaches Principal to ctx.
func NewInterceptor(database store.Store, now func() time.Time, publicProcedures ...string) connect.UnaryInterceptorFunc {
	if now == nil {
		now = time.Now
	}
	public := make(map[string]bool, len(publicProcedures))
	for _, procedure := range publicProcedures {
		public[procedure] = true
	}
	return func(next connect.UnaryFunc) connect.UnaryFunc {
		return func(ctx context.Context, request connect.AnyRequest) (connect.AnyResponse, error) {
			if request.Spec().IsClient || public[request.Spec().Procedure] {
				return next(ctx, request)
			}
			principal, err := AuthenticateHeader(ctx, database, request.Header(), now())
			if err != nil {
				return nil, err
			}
			return next(WithPrincipal(ctx, principal), request)
		}
	}
}

func AuthenticateHeader(ctx context.Context, database store.Store, header interface{ Get(string) string }, now time.Time) (Principal, error) {
	const prefix = "Bearer "
	value := header.Get("authorization")
	if !strings.HasPrefix(value, prefix) {
		return Principal{}, connect.NewError(connect.CodeUnauthenticated, errors.New("missing bearer token"))
	}
	token := strings.TrimSpace(strings.TrimPrefix(value, prefix))
	hash := HashToken(token)
	session, err := database.SessionByTokenHash(ctx, hash)
	if err != nil || now.After(session.ExpiresAt) {
		return Principal{}, connect.NewError(connect.CodeUnauthenticated, errors.New("session is invalid or expired"))
	}
	account, err := database.AccountByID(ctx, session.AccountID)
	if err != nil {
		return Principal{}, connect.NewError(connect.CodeUnauthenticated, errors.New("session account no longer exists"))
	}
	return Principal{
		Account:   account,
		Token:     token,
		TokenHash: hash,
		ExpiresAt: session.ExpiresAt,
	}, nil
}

func HashToken(token string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(token)))
}
