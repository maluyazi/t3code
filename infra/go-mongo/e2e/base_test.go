package e2e

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	filev1 "app/infra/go-mongo/gen/base/file/v1"
	"app/infra/go-mongo/gen/base/file/v1/filev1connect"
	"app/infra/go-mongo/internal/app"
	"app/infra/go-mongo/internal/service"
	"app/infra/go-mongo/internal/storage"
	"app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"golang.org/x/crypto/bcrypt"
)

func TestBaseAPIEndToEnd(t *testing.T) {
	ctx := context.Background()
	database := store.NewMemory()
	objects, err := storage.NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(app.NewHandler(database, objects, service.DevelopmentCodes{Code: "123456"}, []string{"*"}))
	defer server.Close()
	auth := authv1connect.NewAuthServiceClient(server.Client(), server.URL)
	files := filev1connect.NewFileServiceClient(server.Client(), server.URL)

	if _, err := auth.SendPhoneCode(ctx, connect.NewRequest(&authv1.SendPhoneCodeRequest{Phone: "13800138000"})); err != nil {
		t.Fatal(err)
	}
	signIn, err := auth.SignInWithPhone(ctx, connect.NewRequest(&authv1.SignInWithPhoneRequest{Phone: "13800138000", Code: "123456"}))
	if err != nil {
		t.Fatal(err)
	}
	token := signIn.Msg.Token
	if signIn.Msg.Account.Id == "" || signIn.Msg.ExpiresAt.AsTime().Before(time.Now()) {
		t.Fatal("incomplete session")
	}

	sessionRequest := connect.NewRequest(&authv1.GetSessionRequest{})
	sessionRequest.Header().Set("authorization", "Bearer "+token)
	session, err := auth.GetSession(ctx, sessionRequest)
	if err != nil {
		t.Fatal(err)
	}
	if session.Msg.Account.Phone != "13800138000" || session.Msg.Token != token {
		t.Fatal("session did not round trip")
	}

	profileRequest := connect.NewRequest(&authv1.UpdateProfileRequest{DisplayName: "端到端用户"})
	profileRequest.Header().Set("authorization", "Bearer "+token)
	profile, err := auth.UpdateProfile(ctx, profileRequest)
	if err != nil {
		t.Fatal(err)
	}
	if profile.Msg.DisplayName != "端到端用户" {
		t.Fatal("profile was not saved")
	}

	upload := func() string {
		request := connect.NewRequest(&filev1.UploadFileRequest{Name: "hello.txt", ContentType: "text/plain", Data: []byte("hello infra"), IdempotencyKey: "e2e-upload-0001"})
		request.Header().Set("authorization", "Bearer "+token)
		response, err := files.UploadFile(ctx, request)
		if err != nil {
			t.Fatal(err)
		}
		return response.Msg.Id
	}
	fileID := upload()
	if second := upload(); second != fileID {
		t.Fatalf("idempotent upload created %s and %s", fileID, second)
	}
	getRequest := connect.NewRequest(&filev1.GetFileRequest{Id: fileID})
	getRequest.Header().Set("authorization", "Bearer "+token)
	file, err := files.GetFile(ctx, getRequest)
	if err != nil {
		t.Fatal(err)
	}
	if string(file.Msg.Data) != "hello infra" {
		t.Fatalf("unexpected file content %q", file.Msg.Data)
	}

	listRequest := connect.NewRequest(&filev1.ListFilesRequest{PageSize: 10})
	listRequest.Header().Set("authorization", "Bearer "+token)
	list, err := files.ListFiles(ctx, listRequest)
	if err != nil || len(list.Msg.Files) != 1 {
		t.Fatalf("list files: %v, %#v", err, list)
	}

	signOutRequest := connect.NewRequest(&authv1.SignOutRequest{})
	signOutRequest.Header().Set("authorization", "Bearer "+token)
	if _, err := auth.SignOut(ctx, signOutRequest); err != nil {
		t.Fatal(err)
	}
	if _, err := auth.GetSession(ctx, sessionRequest); connect.CodeOf(err) != connect.CodeUnauthenticated {
		t.Fatalf("revoked session returned %v", err)
	}
}

func TestPasswordSignInEndToEnd(t *testing.T) {
	ctx := context.Background()
	database := store.NewMemory()
	hash, err := bcrypt.GenerateFromPassword([]byte("correct-horse-42"), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	if err := database.InsertAccount(ctx, store.Account{ID: "admin", Email: "admin@example.test", PasswordHash: string(hash), DisplayName: "Admin", Roles: []string{"operations_admin"}, CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	objects, _ := storage.NewLocal(t.TempDir())
	server := httptest.NewServer(app.NewHandler(database, objects, service.DevelopmentCodes{Code: "123456"}, []string{"*"}))
	defer server.Close()
	client := authv1connect.NewAuthServiceClient(server.Client(), server.URL)
	response, err := client.SignInWithPassword(ctx, connect.NewRequest(&authv1.SignInWithPasswordRequest{Email: "ADMIN@example.test", Password: "correct-horse-42"}))
	if err != nil {
		t.Fatal(err)
	}
	if response.Msg.Account.Roles[0] != "operations_admin" {
		t.Fatal("fixed role missing")
	}
}
