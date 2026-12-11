package service

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	basestore "app/infra/go-mongo/pkg/store"
	"app/services/lefit/internal/domain"
)

type passPayload struct {
	Version   int    `json:"v"`
	PassID    string `json:"p"`
	AccountID string `json:"a"`
	StoreID   string `json:"s"`
	ExpiresAt int64  `json:"e"`
}

type AccessService struct {
	Accounts basestore.Store
	UOW      domain.UnitOfWork
	Secret   []byte
	Now      func() time.Time
	PassTTL  time.Duration
}

func NewAccessService(accounts basestore.Store, uow domain.UnitOfWork, secret []byte) *AccessService {
	return &AccessService{
		Accounts: accounts,
		UOW:      uow,
		Secret:   append([]byte(nil), secret...),
		Now:      time.Now,
		PassTTL:  60 * time.Second,
	}
}

func (s *AccessService) CreatePass(ctx context.Context, accountID, storeID string) (string, domain.Pass, error) {
	if _, err := s.UOW.Catalog().StoreByID(ctx, storeID); err != nil {
		return "", domain.Pass{}, err
	}
	now := s.Now().UTC()
	card, err := s.UOW.Payments().CardByAccountStore(ctx, accountID, storeID)
	if err != nil || card.Status != domain.CardActive || card.StartsAt.After(now) || card.ExpiresAt.Before(now) {
		return "", domain.Pass{}, domain.FailedPrecondition("an active membership card is required for this store")
	}
	expiresAt := now.Add(s.PassTTL)
	passID := newID()
	rawPayload, _ := json.Marshal(passPayload{
		Version:   1,
		PassID:    passID,
		AccountID: accountID,
		StoreID:   storeID,
		ExpiresAt: expiresAt.Unix(),
	})
	encoded := base64.RawURLEncoding.EncodeToString(rawPayload)
	token := encoded + "." + s.sign(encoded)
	pass := domain.Pass{
		ID:        passID,
		AccountID: accountID,
		StoreID:   storeID,
		TokenHash: hashPass(token),
		ExpiresAt: expiresAt,
		CreatedAt: now,
	}
	if err := s.UOW.Access().InsertPass(ctx, pass); err != nil {
		return "", domain.Pass{}, err
	}
	return token, pass, nil
}

func (s *AccessService) VerifyPass(ctx context.Context, token, storeID, deviceName string) (domain.AccessRecord, error) {
	deviceName = strings.TrimSpace(deviceName)
	payload, ok := s.verifySignature(token)
	if !ok {
		return s.recordFailure(ctx, storeID, "", deviceName, domain.DenialInvalidPass)
	}
	var record domain.AccessRecord
	err := s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		now := s.Now().UTC()
		record = domain.AccessRecord{
			ID:         newID(),
			AccountID:  payload.AccountID,
			StoreID:    storeID,
			DeviceName: deviceName,
			VerifiedAt: now,
		}
		if record.StoreID == "" {
			record.StoreID = payload.StoreID
		}
		pass, err := repos.Access().PassByID(txCtx, payload.PassID)
		if errors.Is(err, domain.ErrNotFound) {
			if store, err := repos.Catalog().StoreByID(txCtx, record.StoreID); err == nil {
				record.StoreName = store.Name
			}
			record.DenialReason = domain.DenialUnknownPass
			return repos.Access().InsertAccessRecord(txCtx, record)
		}
		if err != nil {
			return err
		}
		record.AccountID, record.StoreID = pass.AccountID, pass.StoreID
		if account, err := s.Accounts.AccountByID(txCtx, pass.AccountID); err == nil {
			record.AccountName = account.DisplayName
		}
		if store, err := repos.Catalog().StoreByID(txCtx, pass.StoreID); err == nil {
			record.StoreName = store.Name
		}
		reason := domain.DenialNone
		switch {
		case hashPass(token) != pass.TokenHash || pass.AccountID != payload.AccountID || pass.StoreID != payload.StoreID:
			reason = domain.DenialInvalidPass
		case storeID != "" && storeID != pass.StoreID:
			reason = domain.DenialStoreMismatch
		case !now.Before(pass.ExpiresAt) || now.Unix() >= payload.ExpiresAt:
			reason = domain.DenialExpired
		case pass.UsedAt != nil:
			reason = domain.DenialAlreadyUsed
		}
		if reason == domain.DenialNone {
			card, err := repos.Payments().CardByAccountStore(txCtx, pass.AccountID, pass.StoreID)
			if err != nil || card.Status != domain.CardActive || card.StartsAt.After(now) || card.ExpiresAt.Before(now) {
				reason = domain.DenialNoValidMembership
			}
		}
		if reason == domain.DenialNone {
			pass.UsedAt = &now
			if err := repos.Access().UpdatePass(txCtx, pass); err != nil {
				return err
			}
			record.Allowed = true
		} else {
			record.DenialReason = reason
		}
		return repos.Access().InsertAccessRecord(txCtx, record)
	})
	return record, err
}

func (s *AccessService) ListRecords(ctx context.Context, storeID string, page domain.Page) ([]domain.AccessRecord, error) {
	return s.UOW.Access().ListAccessRecords(ctx, storeID, page)
}

func (s *AccessService) recordFailure(ctx context.Context, storeID, accountID, deviceName string, reason domain.AccessDenialReason) (domain.AccessRecord, error) {
	record := domain.AccessRecord{
		ID:           newID(),
		AccountID:    accountID,
		StoreID:      storeID,
		DeviceName:   deviceName,
		Allowed:      false,
		DenialReason: reason,
		VerifiedAt:   s.Now().UTC(),
	}
	if storeID != "" {
		if store, err := s.UOW.Catalog().StoreByID(ctx, storeID); err == nil {
			record.StoreName = store.Name
		}
	}
	if err := s.UOW.Access().InsertAccessRecord(ctx, record); err != nil {
		return domain.AccessRecord{}, err
	}
	return record, nil
}

func (s *AccessService) verifySignature(token string) (passPayload, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return passPayload{}, false
	}
	provided, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return passPayload{}, false
	}
	mac := hmac.New(sha256.New, s.Secret)
	_, _ = mac.Write([]byte(parts[0]))
	if !hmac.Equal(provided, mac.Sum(nil)) {
		return passPayload{}, false
	}
	data, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return passPayload{}, false
	}
	var payload passPayload
	if err := json.Unmarshal(data, &payload); err != nil || payload.Version != 1 || payload.PassID == "" || payload.AccountID == "" || payload.StoreID == "" {
		return passPayload{}, false
	}
	return payload, true
}

func (s *AccessService) sign(payload string) string {
	mac := hmac.New(sha256.New, s.Secret)
	_, _ = mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func hashPass(token string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(token)))
}
