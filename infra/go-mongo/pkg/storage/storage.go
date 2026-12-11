package storage

import (
	"context"
	"io"
)

const MaxFileSize = 5 << 20

type Provider interface {
	Put(context.Context, string, io.Reader) error
	Get(context.Context, string) (io.ReadCloser, error)
	Delete(context.Context, string) error
}
