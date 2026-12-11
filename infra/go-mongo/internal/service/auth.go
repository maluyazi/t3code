package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"golang.org/x/crypto/bcrypt"
	"google.golang.org/protobuf/types/known/timestamppb"
)

var phonePattern = regexp.MustCompile(`^1[3-9][0-9]{9}$`)

type CodeProvider interface {
	Send(context.Context, string) error
	Verify(context.Context, string, string) bool
}

type DevelopmentCodes struct{ Code string }

func (d DevelopmentCodes) Send(context.Context, string) error { return nil }
func (d DevelopmentCodes) Verify(_ context.Context, _ string, code string) bool {
	return code == d.Code
}

type Auth struct {
	Store        store.Store
	Codes        CodeProvider
	Now          func() time.Time
	defaultRoles []string
}

type AuthOption func(*Auth)

func WithDefaultRoles(roles ...string) AuthOption {
	return func(auth *Auth) { auth.defaultRoles = append([]string(nil), roles...) }
}

func NewAuth(store store.Store, codes CodeProvider, options ...AuthOption) *Auth {
	auth := &Auth{Store: store, Codes: codes, Now: time.Now}
	for _, option := range options {
		option(auth)
	}
	return auth
}

func (s *Auth) SendPhoneCode(ctx context.Context, request *connect.Request[authv1.SendPhoneCodeRequest]) (*connect.Response[authv1.SendPhoneCodeResponse], error) {
	phone := strings.TrimSpace(request.Msg.Phone)
	if !phonePattern.MatchString(phone) {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid phone number"))
	}
	if err := s.Codes.Send(ctx, phone); err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("verification code provider is unavailable"))
	}
	return connect.NewResponse(&authv1.SendPhoneCodeResponse{ExpiresInSeconds: 300}), nil
}

func (s *Auth) SignInWithPhone(ctx context.Context, request *connect.Request[authv1.SignInWithPhoneRequest]) (*connect.Response[authv1.Session], error) {
	phone := strings.TrimSpace(request.Msg.Phone)
	if !phonePattern.MatchString(phone) || !s.Codes.Verify(ctx, phone, request.Msg.Code) {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("invalid phone number or verification code"))
	}
	account, err := s.Store.AccountByPhone(ctx, phone)
	if errors.Is(err, store.ErrNotFound) {
		account = store.Account{ID: newID(), DisplayName: "User " + phone[len(phone)-4:], Phone: phone, Roles: append([]string(nil), s.defaultRoles...), CreatedAt: s.Now().UTC()}
		err = s.Store.InsertAccount(ctx, account)
		if errors.Is(err, store.ErrConflict) {
			account, err = s.Store.AccountByPhone(ctx, phone)
		}
	}
	if err != nil {
		return nil, internalError(err)
	}
	return s.createSession(ctx, account)
}

func (s *Auth) SignInWithPassword(ctx context.Context, request *connect.Request[authv1.SignInWithPasswordRequest]) (*connect.Response[authv1.Session], error) {
	email := strings.ToLower(strings.TrimSpace(request.Msg.Email))
	account, err := s.Store.AccountByEmail(ctx, email)
	if err != nil || account.PasswordHash == "" || bcrypt.CompareHashAndPassword([]byte(account.PasswordHash), []byte(request.Msg.Password)) != nil {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("invalid account or password"))
	}
	return s.createSession(ctx, account)
}

func (s *Auth) GetSession(ctx context.Context, request *connect.Request[authv1.GetSessionRequest]) (*connect.Response[authv1.Session], error) {
	account, rawToken, tokenHash, err := Authenticate(ctx, s.Store, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	session, err := s.Store.SessionByTokenHash(ctx, tokenHash)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("session is invalid or expired"))
	}
	return connect.NewResponse(sessionMessage(account, rawToken, session.ExpiresAt)), nil
}

func (s *Auth) UpdateProfile(ctx context.Context, request *connect.Request[authv1.UpdateProfileRequest]) (*connect.Response[authv1.Account], error) {
	account, _, _, err := Authenticate(ctx, s.Store, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	name := strings.TrimSpace(request.Msg.DisplayName)
	if len([]rune(name)) < 2 || len([]rune(name)) > 40 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("display name must contain 2-40 characters"))
	}
	account.DisplayName = name
	if err := s.Store.UpdateAccount(ctx, account); err != nil {
		return nil, internalError(err)
	}
	return connect.NewResponse(accountMessage(account)), nil
}

func (s *Auth) SignOut(ctx context.Context, request *connect.Request[authv1.SignOutRequest]) (*connect.Response[authv1.SignOutResponse], error) {
	_, _, tokenHash, err := Authenticate(ctx, s.Store, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	if err := s.Store.DeleteSession(ctx, tokenHash); err != nil {
		return nil, internalError(err)
	}
	return connect.NewResponse(&authv1.SignOutResponse{}), nil
}

func (s *Auth) createSession(ctx context.Context, account store.Account) (*connect.Response[authv1.Session], error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return nil, internalError(err)
	}
	token := base64.RawURLEncoding.EncodeToString(bytes)
	expiresAt := s.Now().Add(30 * 24 * time.Hour).UTC()
	if err := s.Store.InsertSession(ctx, store.Session{TokenHash: hashToken(token), AccountID: account.ID, ExpiresAt: expiresAt, CreatedAt: s.Now().UTC()}); err != nil {
		return nil, internalError(err)
	}
	return connect.NewResponse(&authv1.Session{Token: token, ExpiresAt: timestamppb.New(expiresAt), Account: accountMessage(account)}), nil
}

func Authenticate(ctx context.Context, database store.Store, header interface{ Get(string) string }, now time.Time) (store.Account, string, string, error) {
	const prefix = "Bearer "
	value := header.Get("authorization")
	if !strings.HasPrefix(value, prefix) {
		return store.Account{}, "", "", connect.NewError(connect.CodeUnauthenticated, errors.New("missing bearer token"))
	}
	token := strings.TrimSpace(strings.TrimPrefix(value, prefix))
	hash := hashToken(token)
	session, err := database.SessionByTokenHash(ctx, hash)
	if err != nil || now.After(session.ExpiresAt) {
		return store.Account{}, "", "", connect.NewError(connect.CodeUnauthenticated, errors.New("session is invalid or expired"))
	}
	account, err := database.AccountByID(ctx, session.AccountID)
	if err != nil {
		return store.Account{}, "", "", connect.NewError(connect.CodeUnauthenticated, errors.New("session account no longer exists"))
	}
	return account, token, hash, nil
}

func accountMessage(account store.Account) *authv1.Account {
	return &authv1.Account{Id: account.ID, DisplayName: account.DisplayName, Phone: account.Phone, Email: account.Email, Roles: account.Roles, CreatedAt: timestamppb.New(account.CreatedAt)}
}
func sessionMessage(account store.Account, token string, expiresAt time.Time) *authv1.Session {
	return &authv1.Session{Token: token, ExpiresAt: timestamppb.New(expiresAt), Account: accountMessage(account)}
}
func hashToken(token string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(token))) }
func newID() string {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(bytes)
}
func internalError(err error) error {
	var connectErr *connect.Error
	if errors.As(err, &connectErr) {
		return err
	}
	return connect.NewError(connect.CodeInternal, err)
}
