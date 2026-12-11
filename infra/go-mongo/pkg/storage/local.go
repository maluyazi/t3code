package storage

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

type Local struct{ directory string }

func NewLocal(directory string) (*Local, error) {
	if err := os.MkdirAll(directory, 0o700); err != nil {
		return nil, err
	}
	return &Local{directory: directory}, nil
}

func (l *Local) Put(_ context.Context, key string, content io.Reader) error {
	path := filepath.Join(l.directory, filepath.Base(key))
	temporary, err := os.CreateTemp(l.directory, ".upload-*")
	if err != nil {
		return err
	}
	defer os.Remove(temporary.Name())
	if _, err = io.Copy(temporary, io.LimitReader(content, MaxFileSize+1)); err != nil {
		temporary.Close()
		return err
	}
	if err = temporary.Sync(); err != nil {
		temporary.Close()
		return err
	}
	if err = temporary.Close(); err != nil {
		return err
	}
	if err = os.Rename(temporary.Name(), path); err != nil {
		if removeErr := os.Remove(path); removeErr != nil {
			return fmt.Errorf("replace object: %w", err)
		}
		return os.Rename(temporary.Name(), path)
	}
	return nil
}

func (l *Local) Get(_ context.Context, key string) (io.ReadCloser, error) {
	return os.Open(filepath.Join(l.directory, filepath.Base(key)))
}

func (l *Local) Delete(_ context.Context, key string) error {
	err := os.Remove(filepath.Join(l.directory, filepath.Base(key)))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
