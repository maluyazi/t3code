package lefitapi

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"app/infra/go-mongo/internal/lefit"
	baseservice "app/infra/go-mongo/internal/service"
	basestore "app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
)

const (
	RoleMember = "member"
	RoleAdmin  = "operations_admin"
)

type header interface{ Get(string) string }

func authenticate(ctx context.Context, accounts basestore.Store, value header, now time.Time, role string) (basestore.Account, error) {
	account, _, _, err := baseservice.Authenticate(ctx, accounts, value, now)
	if err != nil {
		return basestore.Account{}, err
	}
	if !slices.Contains(account.Roles, role) {
		return basestore.Account{}, connect.NewError(connect.CodePermissionDenied, fmt.Errorf("%s role required", role))
	}
	return account, nil
}

func authenticateEither(ctx context.Context, accounts basestore.Store, value header, now time.Time) (basestore.Account, error) {
	account, _, _, err := baseservice.Authenticate(ctx, accounts, value, now)
	if err != nil {
		return basestore.Account{}, err
	}
	if !slices.Contains(account.Roles, RoleMember) && !slices.Contains(account.Roles, RoleAdmin) {
		return basestore.Account{}, connect.NewError(connect.CodePermissionDenied, errors.New("no application role assigned"))
	}
	return account, nil
}

func required(value, field string, max int) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" || len([]rune(value)) > max {
		return "", connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("invalid %s", field))
	}
	return value, nil
}

func idempotencyKey(value string) (string, error) {
	if len(value) < 8 || len(value) > 128 {
		return "", connect.NewError(connect.CodeInvalidArgument, errors.New("idempotency key must contain 8-128 characters"))
	}
	return value, nil
}

func pageOptions(size int32, token string) (lefit.Page, error) {
	limit := int(size)
	if limit == 0 {
		limit = 30
	}
	if limit < 1 || limit > 100 {
		return lefit.Page{}, connect.NewError(connect.CodeInvalidArgument, errors.New("page size must be between 1 and 100"))
	}
	offset, err := basestore.DecodePageToken(token)
	if err != nil {
		return lefit.Page{}, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return lefit.Page{Offset: offset, Limit: limit + 1}, nil
}

func nextToken(page lefit.Page, count int) string {
	if count <= page.Limit-1 {
		return ""
	}
	return basestore.EncodePageToken(page.Offset + page.Limit - 1)
}

func trimPage[T any](values []T, page lefit.Page) []T {
	if len(values) >= page.Limit {
		return values[:page.Limit-1]
	}
	return values
}

func domainError(err error) error {
	if err == nil {
		return nil
	}
	var connectError *connect.Error
	if errors.As(err, &connectError) {
		return err
	}
	switch {
	case errors.Is(err, lefit.ErrNotFound):
		return connect.NewError(connect.CodeNotFound, errors.New("resource not found"))
	case errors.Is(err, lefit.ErrConflict):
		return connect.NewError(connect.CodeAlreadyExists, errors.New("resource already exists"))
	case errors.Is(err, lefit.ErrCapacity):
		return connect.NewError(connect.CodeResourceExhausted, errors.New("class session is full"))
	default:
		return connect.NewError(connect.CodeInternal, errors.New("internal service error"))
	}
}

func newID() string {
	value := make([]byte, 16)
	if _, err := rand.Read(value); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(value)
}
