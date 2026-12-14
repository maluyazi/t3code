package connectapi

import (
	"errors"
	"log/slog"

	basestore "app/infra/go-mongo/pkg/store"
	"app/services/lefit/internal/domain"
	"connectrpc.com/connect"
)

func pageOptions(size int32, token string) (domain.Page, error) {
	limit := int(size)
	if limit == 0 {
		limit = 30
	}
	if limit < 1 || limit > 100 {
		return domain.Page{}, connect.NewError(connect.CodeInvalidArgument, errors.New("page size must be between 1 and 100"))
	}
	offset, err := basestore.DecodePageToken(token)
	if err != nil {
		return domain.Page{}, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return domain.Page{Offset: offset, Limit: limit + 1}, nil
}

func nextToken(page domain.Page, count int) string {
	if count <= page.Limit-1 {
		return ""
	}
	return basestore.EncodePageToken(page.Offset + page.Limit - 1)
}

func trimPage[T any](values []T, page domain.Page) []T {
	if len(values) >= page.Limit {
		return values[:page.Limit-1]
	}
	return values
}

func toConnectError(err error) error {
	if err == nil {
		return nil
	}
	var connectErr *connect.Error
	if errors.As(err, &connectErr) {
		return err
	}
	var domainErr *domain.DomainError
	if errors.As(err, &domainErr) {
		switch domainErr.Kind {
		case domain.ErrInvalidArgument:
			return connect.NewError(connect.CodeInvalidArgument, domainErr)
		case domain.ErrFailedPrecondition:
			return connect.NewError(connect.CodeFailedPrecondition, domainErr)
		case domain.ErrAlreadyExists:
			return connect.NewError(connect.CodeAlreadyExists, domainErr)
		case domain.ErrNotFoundKind:
			return connect.NewError(connect.CodeNotFound, domainErr)
		case domain.ErrResourceExhausted:
			return connect.NewError(connect.CodeResourceExhausted, domainErr)
		case domain.ErrUnimplemented:
			return connect.NewError(connect.CodeUnimplemented, domainErr)
		case domain.ErrPermissionDenied:
			return connect.NewError(connect.CodePermissionDenied, domainErr)
		}
	}
	switch {
	case errors.Is(err, domain.ErrNotFound):
		return connect.NewError(connect.CodeNotFound, errors.New("resource not found"))
	case errors.Is(err, domain.ErrConflict):
		return connect.NewError(connect.CodeAlreadyExists, errors.New("resource already exists"))
	case errors.Is(err, domain.ErrCapacity):
		return connect.NewError(connect.CodeResourceExhausted, errors.New("class session is full"))
	default:
		slog.Error("unhandled lefit service error", "error", err)
		return connect.NewError(connect.CodeInternal, errors.New("internal service error"))
	}
}
