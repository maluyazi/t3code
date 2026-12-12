package e2e

import (
	"context"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	filev1 "app/infra/go-mongo/gen/base/file/v1"
	"app/infra/go-mongo/gen/base/file/v1/filev1connect"
	"app/infra/go-mongo/pkg/auth"
	"app/infra/go-mongo/pkg/server"
	"app/infra/go-mongo/pkg/storage"
	"app/infra/go-mongo/pkg/store"
	"connectrpc.com/connect"
	"golang.org/x/crypto/bcrypt"
)

func openTestStore(t *testing.T) store.Store {
	t.Helper()
	uri := strings.TrimSpace(os.Getenv("TEST_MONGO_URI"))
	if uri == "" {
		return store.NewMemory()
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	dbName := fmt.Sprintf("test_base_%d", time.Now().UnixNano())
	db, closeClient, err := server.OpenMongoDatabase(ctx, uri, dbName)
	if err != nil {
		t.Fatalf("connect TEST_MONGO_URI: %v", err)
	}
	t.Cleanup(func() {
		dropCtx, dropCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer dropCancel()
		_ = db.Drop(dropCtx)
		closeClient()
	})
	mongoStore := store.NewMongo(db)
	if err := mongoStore.EnsureIndexes(ctx); err != nil {
		t.Fatalf("ensure base indexes: %v", err)
	}
	return mongoStore
}

func TestBaseAuthAndFileEndToEnd(t *testing.T) {
	ctx := context.Background()
	database := openTestStore(t)
	objects, err := storage.NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	httpServer := httptest.NewServer(server.NewHandler(database, objects, auth.DevelopmentCodes{Code: "123456"}, []string{"http://localhost:5173", "app://local"}))
	defer httpServer.Close()

	authClient := authv1connect.NewAuthServiceClient(httpServer.Client(), httpServer.URL)
	fileClient := filev1connect.NewFileServiceClient(httpServer.Client(), httpServer.URL)

	if _, err := authClient.SendPhoneCode(ctx, connect.NewRequest(&authv1.SendPhoneCodeRequest{Phone: "13800138000"})); err != nil {
		t.Fatal(err)
	}
	signIn, err := authClient.SignInWithPhone(ctx, connect.NewRequest(&authv1.SignInWithPhoneRequest{Phone: "13800138000", Code: "123456"}))
	if err != nil {
		t.Fatal(err)
	}
	token := signIn.Msg.Session.Token

	// Unauthenticated request must be rejected by the Connect Auth Interceptor.
	if _, err := authClient.GetSession(ctx, connect.NewRequest(&authv1.GetSessionRequest{})); connect.CodeOf(err) != connect.CodeUnauthenticated {
		t.Fatalf("expected unauthenticated without token, got %v", err)
	}

	sessionRequest := connect.NewRequest(&authv1.GetSessionRequest{})
	sessionRequest.Header().Set("authorization", "Bearer "+token)
	session, err := authClient.GetSession(ctx, sessionRequest)
	if err != nil || session.Msg.Session.Account.Phone != "13800138000" {
		t.Fatalf("unexpected session: %v, %#v", err, session)
	}

	updateRequest := connect.NewRequest(&authv1.UpdateProfileRequest{DisplayName: "Member One"})
	updateRequest.Header().Set("authorization", "Bearer "+token)
	updated, err := authClient.UpdateProfile(ctx, updateRequest)
	if err != nil || updated.Msg.Account.DisplayName != "Member One" {
		t.Fatalf("unexpected profile update: %v, %#v", err, updated)
	}

	upload := func() string {
		request := connect.NewRequest(&filev1.UploadFileRequest{Name: "hello.txt", ContentType: "text/plain", Data: []byte("hello infra"), IdempotencyKey: "e2e-upload-0001"})
		request.Header().Set("authorization", "Bearer "+token)
		response, err := fileClient.UploadFile(ctx, request)
		if err != nil {
			t.Fatal(err)
		}
		return response.Msg.File.Id
	}
	fileID := upload()
	if second := upload(); second != fileID {
		t.Fatalf("idempotent upload created %s and %s", fileID, second)
	}

	getRequest := connect.NewRequest(&filev1.GetFileRequest{Id: fileID})
	getRequest.Header().Set("authorization", "Bearer "+token)
	file, err := fileClient.GetFile(ctx, getRequest)
	if err != nil || string(file.Msg.Data) != "hello infra" {
		t.Fatalf("unexpected file: %v", err)
	}

	listRequest := connect.NewRequest(&filev1.ListFilesRequest{PageSize: 10})
	listRequest.Header().Set("authorization", "Bearer "+token)
	list, err := fileClient.ListFiles(ctx, listRequest)
	if err != nil || len(list.Msg.Files) != 1 {
		t.Fatalf("list files: %v, %#v", err, list)
	}

	signOutRequest := connect.NewRequest(&authv1.SignOutRequest{})
	signOutRequest.Header().Set("authorization", "Bearer "+token)
	if _, err := authClient.SignOut(ctx, signOutRequest); err != nil {
		t.Fatal(err)
	}
	if _, err := authClient.GetSession(ctx, sessionRequest); connect.CodeOf(err) != connect.CodeUnauthenticated {
		t.Fatalf("revoked session returned %v", err)
	}
}

func TestPasswordSignInEndToEnd(t *testing.T) {
	ctx := context.Background()
	database := openTestStore(t)
	hash, err := bcrypt.GenerateFromPassword([]byte("correct-horse-42"), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	if err := database.InsertAccount(ctx, store.Account{ID: "admin", Email: "admin@example.test", PasswordHash: string(hash), DisplayName: "Admin", Roles: []string{"operations_admin"}, CreatedAt: time.Now().UTC()}); err != nil {
		t.Fatal(err)
	}
	objects, _ := storage.NewLocal(t.TempDir())
	httpServer := httptest.NewServer(server.NewHandler(database, objects, auth.DevelopmentCodes{Code: "123456"}, []string{"*"}))
	defer httpServer.Close()

	client := authv1connect.NewAuthServiceClient(httpServer.Client(), httpServer.URL)
	response, err := client.SignInWithPassword(ctx, connect.NewRequest(&authv1.SignInWithPasswordRequest{Email: "ADMIN@example.test", Password: "correct-horse-42"}))
	if err != nil {
		t.Fatal(err)
	}
	if response.Msg.Session.Account.Roles[0] != "operations_admin" {
		t.Fatal("fixed role missing")
	}
}
