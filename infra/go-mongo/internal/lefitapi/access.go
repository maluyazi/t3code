package lefitapi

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

	accessv1 "app/infra/go-mongo/gen/lefit/access/v1"
	"app/infra/go-mongo/internal/lefit"
	basestore "app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type AccessService struct {
	Accounts basestore.Store
	Data     lefit.Database
	Secret   []byte
	PassTTL  time.Duration
	Now      func() time.Time
}

func NewAccess(accounts basestore.Store, data lefit.Database, secret []byte) *AccessService {
	return &AccessService{Accounts: accounts, Data: data, Secret: secret, PassTTL: 90 * time.Second, Now: time.Now}
}

type passPayload struct {
	Version   int    `json:"v"`
	PassID    string `json:"jti"`
	AccountID string `json:"sub"`
	StoreID   string `json:"store"`
	ExpiresAt int64  `json:"exp"`
}

func (s *AccessService) CreatePass(ctx context.Context, request *connect.Request[accessv1.CreatePassRequest]) (*connect.Response[accessv1.AccessPass], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	if len(s.Secret) < 32 {
		return nil, connect.NewError(connect.CodeFailedPrecondition, errors.New("access signing key is not configured"))
	}
	var response *accessv1.AccessPass
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		store, err := repository.StoreByID(request.Msg.StoreId)
		if err != nil {
			return err
		}
		now := s.Now().UTC()
		card, err := repository.CardByAccountStore(account.ID, store.ID)
		if err != nil || card.Status != lefit.CardActive || card.StartsAt.After(now) || card.ExpiresAt.Before(now) {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("an active membership card is required for this store"))
		}
		passID := newID()
		expiresAt := now.Add(s.PassTTL)
		payload, err := json.Marshal(passPayload{Version: 1, PassID: passID, AccountID: account.ID, StoreID: store.ID, ExpiresAt: expiresAt.Unix()})
		if err != nil {
			return err
		}
		encoded := base64.RawURLEncoding.EncodeToString(payload)
		token := encoded + "." + s.sign(encoded)
		if err := repository.InsertPass(lefit.Pass{ID: passID, AccountID: account.ID, StoreID: store.ID, TokenHash: hashPass(token), ExpiresAt: expiresAt}); err != nil {
			return err
		}
		response = &accessv1.AccessPass{Token: token, StoreId: store.ID, ExpiresAt: timestamppb.New(expiresAt)}
		return nil
	})
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(response), nil
}

func (s *AccessService) VerifyPass(ctx context.Context, request *connect.Request[accessv1.VerifyPassRequest]) (*connect.Response[accessv1.VerifyPassResponse], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	payload, validSignature := s.verifySignature(request.Msg.Token)
	if !validSignature {
		return s.recordFailure(ctx, request.Msg, "", "invalid_signature")
	}
	var response *accessv1.VerifyPassResponse
	err := s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		now := s.Now().UTC()
		record := lefit.AccessRecord{ID: newID(), StoreID: request.Msg.StoreId, DeviceName: strings.TrimSpace(request.Msg.DeviceName), VerifiedAt: now}
		pass, err := repository.PassByID(payload.PassID)
		if err != nil {
			if errors.Is(err, lefit.ErrNotFound) {
				record.Reason = "unknown_pass"
				if err := repository.InsertAccessRecord(record); err != nil {
					return err
				}
				response = &accessv1.VerifyPassResponse{Allowed: false, Reason: record.Reason, Record: accessRecordMessage(record)}
				return nil
			}
			return err
		}
		record.AccountID, record.StoreID = pass.AccountID, pass.StoreID
		if account, err := s.Accounts.AccountByID(ctx, pass.AccountID); err == nil {
			record.AccountName = account.DisplayName
		}
		if store, err := repository.StoreByID(pass.StoreID); err == nil {
			record.StoreName = store.Name
		}
		reason := ""
		switch {
		case hashPass(request.Msg.Token) != pass.TokenHash || pass.AccountID != payload.AccountID || pass.StoreID != payload.StoreID:
			reason = "invalid_pass"
		case request.Msg.StoreId != "" && request.Msg.StoreId != pass.StoreID:
			reason = "store_mismatch"
		case !now.Before(pass.ExpiresAt) || now.Unix() >= payload.ExpiresAt:
			reason = "expired"
		case pass.UsedAt != nil:
			reason = "already_used"
		}
		if reason == "" {
			card, err := repository.CardByAccountStore(pass.AccountID, pass.StoreID)
			if err != nil || card.Status != lefit.CardActive || card.StartsAt.After(now) || card.ExpiresAt.Before(now) {
				reason = "no_valid_membership"
			}
		}
		if reason == "" {
			pass.UsedAt = &now
			if err := repository.UpdatePass(pass); err != nil {
				return err
			}
			record.Allowed = true
			record.Reason = "ok"
		} else {
			record.Reason = reason
		}
		if err := repository.InsertAccessRecord(record); err != nil {
			return err
		}
		response = &accessv1.VerifyPassResponse{Allowed: record.Allowed, Reason: record.Reason, Record: accessRecordMessage(record)}
		return nil
	})
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(response), nil
}

func (s *AccessService) ListRecords(ctx context.Context, request *connect.Request[accessv1.ListRecordsRequest]) (*connect.Response[accessv1.ListRecordsResponse], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(request.Msg.PageSize, request.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	response := &accessv1.ListRecordsResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListAccessRecords(request.Msg.StoreId, page)
		if err != nil {
			return err
		}
		response.NextPageToken = nextToken(page, len(values))
		for _, value := range trimPage(values, page) {
			response.Records = append(response.Records, accessRecordMessage(value))
		}
		return nil
	})
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(response), nil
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
	expected := mac.Sum(nil)
	if !hmac.Equal(provided, expected) {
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
func hashPass(token string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(token))) }
func (s *AccessService) recordFailure(ctx context.Context, request *accessv1.VerifyPassRequest, accountID, reason string) (*connect.Response[accessv1.VerifyPassResponse], error) {
	var record lefit.AccessRecord
	err := s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		record = lefit.AccessRecord{ID: newID(), AccountID: accountID, StoreID: request.StoreId, DeviceName: strings.TrimSpace(request.DeviceName), Reason: reason, VerifiedAt: s.Now().UTC()}
		if store, err := repository.StoreByID(request.StoreId); err == nil {
			record.StoreName = store.Name
		}
		return repository.InsertAccessRecord(record)
	})
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(&accessv1.VerifyPassResponse{Allowed: false, Reason: reason, Record: accessRecordMessage(record)}), nil
}
func accessRecordMessage(value lefit.AccessRecord) *accessv1.AccessRecord {
	return &accessv1.AccessRecord{Id: value.ID, AccountId: value.AccountID, AccountName: value.AccountName, StoreId: value.StoreID, StoreName: value.StoreName, DeviceName: value.DeviceName, Allowed: value.Allowed, Reason: value.Reason, VerifiedAt: timestamppb.New(value.VerifiedAt)}
}
