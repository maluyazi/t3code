package service

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"time"

	filev1 "app/infra/go-mongo/gen/base/file/v1"
	"app/infra/go-mongo/internal/storage"
	"app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type Files struct {
	Store   store.Store
	Storage storage.Provider
	Now     func() time.Time
}

func NewFiles(store store.Store, storage storage.Provider) *Files {
	return &Files{Store: store, Storage: storage, Now: time.Now}
}

func (s *Files) UploadFile(ctx context.Context, request *connect.Request[filev1.UploadFileRequest]) (*connect.Response[filev1.File], error) {
	account, _, _, err := authenticate(ctx, s.Store, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	message := request.Msg
	name := strings.TrimSpace(message.Name)
	if name == "" || len(name) > 200 || len(message.Data) == 0 || len(message.Data) > storage.MaxFileSize || len(message.IdempotencyKey) < 8 || len(message.IdempotencyKey) > 128 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid file name, content, size, or idempotency key"))
	}
	if existing, err := s.Store.FileByIdempotencyKey(ctx, account.ID, message.IdempotencyKey); err == nil {
		return connect.NewResponse(fileMessage(existing)), nil
	} else if !errors.Is(err, store.ErrNotFound) {
		return nil, internalError(err)
	}
	file := store.File{ID: newID(), Name: name, ContentType: message.ContentType, SizeBytes: int64(len(message.Data)), OwnerID: account.ID, IdempotencyKey: message.IdempotencyKey, CreatedAt: s.Now().UTC()}
	file.StorageKey = account.ID + "/" + file.ID
	if err := s.Storage.Put(ctx, file.StorageKey, bytes.NewReader(message.Data)); err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("storage provider is unavailable"))
	}
	if err := s.Store.InsertFile(ctx, file); err != nil {
		_ = s.Storage.Delete(ctx, file.StorageKey)
		if errors.Is(err, store.ErrConflict) {
			existing, lookupErr := s.Store.FileByIdempotencyKey(ctx, account.ID, message.IdempotencyKey)
			if lookupErr == nil {
				return connect.NewResponse(fileMessage(existing)), nil
			}
		}
		return nil, internalError(err)
	}
	return connect.NewResponse(fileMessage(file)), nil
}

func (s *Files) GetFile(ctx context.Context, request *connect.Request[filev1.GetFileRequest]) (*connect.Response[filev1.GetFileResponse], error) {
	_, file, err := s.ownedFile(ctx, request.Header(), request.Msg.Id)
	if err != nil {
		return nil, err
	}
	reader, err := s.Storage.Get(ctx, file.StorageKey)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("stored object is unavailable"))
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, storage.MaxFileSize+1))
	if err != nil || len(data) > storage.MaxFileSize {
		return nil, internalError(errors.New("invalid stored object"))
	}
	return connect.NewResponse(&filev1.GetFileResponse{File: fileMessage(file), Data: data}), nil
}

func (s *Files) ListFiles(ctx context.Context, request *connect.Request[filev1.ListFilesRequest]) (*connect.Response[filev1.ListFilesResponse], error) {
	account, _, _, err := authenticate(ctx, s.Store, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	limit := int(request.Msg.PageSize)
	if limit == 0 {
		limit = 20
	}
	if limit < 1 || limit > 100 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("page size must be between 1 and 100"))
	}
	offset, err := store.DecodePageToken(request.Msg.PageToken)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	files, err := s.Store.ListFiles(ctx, account.ID, offset, limit+1)
	if err != nil {
		return nil, internalError(err)
	}
	response := &filev1.ListFilesResponse{}
	if len(files) > limit {
		response.NextPageToken = store.EncodePageToken(offset + limit)
		files = files[:limit]
	}
	for _, file := range files {
		response.Files = append(response.Files, fileMessage(file))
	}
	return connect.NewResponse(response), nil
}

func (s *Files) DeleteFile(ctx context.Context, request *connect.Request[filev1.DeleteFileRequest]) (*connect.Response[filev1.DeleteFileResponse], error) {
	_, file, err := s.ownedFile(ctx, request.Header(), request.Msg.Id)
	if err != nil {
		return nil, err
	}
	if err := s.Store.DeleteFile(ctx, file.ID); err != nil {
		return nil, internalError(err)
	}
	if err := s.Storage.Delete(ctx, file.StorageKey); err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("metadata deleted; object cleanup must be retried"))
	}
	return connect.NewResponse(&filev1.DeleteFileResponse{}), nil
}

func (s *Files) ownedFile(ctx context.Context, header interface{ Get(string) string }, id string) (store.Account, store.File, error) {
	account, _, _, err := authenticate(ctx, s.Store, header, s.Now())
	if err != nil {
		return store.Account{}, store.File{}, err
	}
	file, err := s.Store.FileByID(ctx, id)
	if errors.Is(err, store.ErrNotFound) || file.OwnerID != account.ID {
		return store.Account{}, store.File{}, connect.NewError(connect.CodeNotFound, errors.New("file not found"))
	}
	if err != nil {
		return store.Account{}, store.File{}, internalError(err)
	}
	return account, file, nil
}

func fileMessage(file store.File) *filev1.File {
	return &filev1.File{Id: file.ID, Name: file.Name, ContentType: file.ContentType, SizeBytes: file.SizeBytes, OwnerId: file.OwnerID, CreatedAt: timestamppb.New(file.CreatedAt)}
}
