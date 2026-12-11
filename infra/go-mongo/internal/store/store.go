package store

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound = errors.New("record not found")
	ErrConflict = errors.New("record already exists")
)

type Account struct {
	ID           string    `bson:"_id"`
	DisplayName  string    `bson:"displayName"`
	Phone        string    `bson:"phone,omitempty"`
	Email        string    `bson:"email,omitempty"`
	PasswordHash string    `bson:"passwordHash,omitempty"`
	Roles        []string  `bson:"roles"`
	CreatedAt    time.Time `bson:"createdAt"`
}

type Session struct {
	TokenHash string    `bson:"_id"`
	AccountID string    `bson:"accountId"`
	ExpiresAt time.Time `bson:"expiresAt"`
	CreatedAt time.Time `bson:"createdAt"`
}

type File struct {
	ID             string    `bson:"_id"`
	Name           string    `bson:"name"`
	ContentType    string    `bson:"contentType"`
	SizeBytes      int64     `bson:"sizeBytes"`
	OwnerID        string    `bson:"ownerId"`
	StorageKey     string    `bson:"storageKey"`
	IdempotencyKey string    `bson:"idempotencyKey"`
	CreatedAt      time.Time `bson:"createdAt"`
}

type Store interface {
	AccountByID(context.Context, string) (Account, error)
	AccountByPhone(context.Context, string) (Account, error)
	AccountByEmail(context.Context, string) (Account, error)
	InsertAccount(context.Context, Account) error
	UpdateAccount(context.Context, Account) error
	InsertSession(context.Context, Session) error
	SessionByTokenHash(context.Context, string) (Session, error)
	DeleteSession(context.Context, string) error
	InsertFile(context.Context, File) error
	FileByID(context.Context, string) (File, error)
	FileByIdempotencyKey(context.Context, string, string) (File, error)
	ListFiles(context.Context, string, int, int) ([]File, error)
	DeleteFile(context.Context, string) error
}
