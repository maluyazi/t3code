package auth

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"regexp"
	"strings"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/pkg/store"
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

type Service struct {
	Store        store.Store
	Codes        CodeProvider
	Now          func() time.Time
	defaultRoles []string
}

type Option func(*Service)

func WithDefaultRoles(roles ...string) Option {
	return func(s *Service) { s.defaultRoles = append([]string(nil), roles...) }
}

func WithClock(now func() time.Time) Option {
	return func(s *Service) {
		if now != nil {
			s.Now = now
		}
	}
}

func NewService(database store.Store, codes CodeProvider, options ...Option) *Service {
	s := &Service{Store: database, Codes: codes, Now: time.Now}
	for _, option := range options {
		option(s)
	}
	return s
}

func (s *Service) SendPhoneCode(ctx context.Context, request *connect.Request[authv1.SendPhoneCodeRequest]) (*connect.Response[authv1.SendPhoneCodeResponse], error) {
	phone := strings.TrimSpace(request.Msg.Phone)
	if !phonePattern.MatchString(phone) {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid phone number"))
	}
	if err := s.Codes.Send(ctx, phone); err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("verification code provider is unavailable"))
	}
	return connect.NewResponse(&authv1.SendPhoneCodeResponse{ExpiresInSeconds: 300}), nil
}

func (s *Service) SignInWithPhone(ctx context.Context, request *connect.Request[authv1.SignInWithPhoneRequest]) (*connect.Response[authv1.SignInWithPhoneResponse], error) {
	phone := strings.TrimSpace(request.Msg.Phone)
	if !phonePattern.MatchString(phone) || !s.Codes.Verify(ctx, phone, request.Msg.Code) {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("invalid phone number or verification code"))
	}
	account, err := s.Store.AccountByPhone(ctx, phone)
	if errors.Is(err, store.ErrNotFound) {
		account = store.Account{
			ID:          newID(),
			DisplayName: "User " + phone[len(phone)-4:],
			Phone:       phone,
			Roles:       append([]string(nil), s.defaultRoles...),
			CreatedAt:   s.Now().UTC(),
		}
		err = s.Store.InsertAccount(ctx, account)
		if errors.Is(err, store.ErrConflict) {
			account, err = s.Store.AccountByPhone(ctx, phone)
		}
	}
	if err != nil {
		return nil, internalError(err)
	}
	session, err := s.createSession(ctx, account)
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&authv1.SignInWithPhoneResponse{Session: session}), nil
}

func (s *Service) SignInWithPassword(ctx context.Context, request *connect.Request[authv1.SignInWithPasswordRequest]) (*connect.Response[authv1.SignInWithPasswordResponse], error) {
	email := strings.ToLower(strings.TrimSpace(request.Msg.Email))
	account, err := s.Store.AccountByEmail(ctx, email)
	if err != nil || account.PasswordHash == "" || bcrypt.CompareHashAndPassword([]byte(account.PasswordHash), []byte(request.Msg.Password)) != nil {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("invalid account or password"))
	}
	session, err := s.createSession(ctx, account)
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&authv1.SignInWithPasswordResponse{Session: session}), nil
}

func (s *Service) GetSession(ctx context.Context, _ *connect.Request[authv1.GetSessionRequest]) (*connect.Response[authv1.GetSessionResponse], error) {
	principal, err := RequirePrincipal(ctx)
	if err != nil {
		return nil, err
	}
	return connect.NewResponse(&authv1.GetSessionResponse{
		Session: sessionMessage(principal.Account, principal.Token, principal.ExpiresAt),
	}), nil
}

func (s *Service) UpdateProfile(ctx context.Context, request *connect.Request[authv1.UpdateProfileRequest]) (*connect.Response[authv1.UpdateProfileResponse], error) {
	principal, err := RequirePrincipal(ctx)
	if err != nil {
		return nil, err
	}
	name := strings.TrimSpace(request.Msg.DisplayName)
	if len([]rune(name)) < 2 || len([]rune(name)) > 40 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("display name must contain 2-40 characters"))
	}
	account := principal.Account
	account.DisplayName = name
	if err := s.Store.UpdateAccount(ctx, account); err != nil {
		return nil, internalError(err)
	}
	return connect.NewResponse(&authv1.UpdateProfileResponse{Account: accountMessage(account)}), nil
}

func (s *Service) SignOut(ctx context.Context, _ *connect.Request[authv1.SignOutRequest]) (*connect.Response[authv1.SignOutResponse], error) {
	principal, err := RequirePrincipal(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.Store.DeleteSession(ctx, principal.TokenHash); err != nil {
		return nil, internalError(err)
	}
	return connect.NewResponse(&authv1.SignOutResponse{}), nil
}

func (s *Service) createSession(ctx context.Context, account store.Account) (*authv1.Session, error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return nil, internalError(err)
	}
	token := base64.RawURLEncoding.EncodeToString(bytes)
	expiresAt := s.Now().Add(30 * 24 * time.Hour).UTC()
	if err := s.Store.InsertSession(ctx, store.Session{
		TokenHash: HashToken(token),
		AccountID: account.ID,
		ExpiresAt: expiresAt,
		CreatedAt: s.Now().UTC(),
	}); err != nil {
		return nil, internalError(err)
	}
	return sessionMessage(account, token, expiresAt), nil
}

func accountMessage(account store.Account) *authv1.Account {
	return &authv1.Account{
		Id:          account.ID,
		DisplayName: account.DisplayName,
		Phone:       account.Phone,
		Email:       account.Email,
		Roles:       account.Roles,
		CreatedAt:   timestamppb.New(account.CreatedAt),
	}
}

func sessionMessage(account store.Account, token string, expiresAt time.Time) *authv1.Session {
	return &authv1.Session{
		Token:     token,
		ExpiresAt: timestamppb.New(expiresAt),
		Account:   accountMessage(account),
	}
}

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
