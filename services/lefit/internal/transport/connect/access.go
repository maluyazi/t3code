package connectapi

import (
	"context"

	"app/infra/go-mongo/pkg/auth"
	accessv1 "app/services/lefit/gen/lefit/access/v1"
	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/service"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type AccessHandler struct {
	Service *service.AccessService
}

func NewAccessHandler(svc *service.AccessService) *AccessHandler {
	return &AccessHandler{Service: svc}
}

func (h *AccessHandler) CreatePass(ctx context.Context, req *connect.Request[accessv1.CreatePassRequest]) (*connect.Response[accessv1.CreatePassResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	token, pass, err := h.Service.CreatePass(ctx, account.ID, req.Msg.StoreId)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&accessv1.CreatePassResponse{
		Pass: &accessv1.AccessPass{
			Token:     token,
			StoreId:   pass.StoreID,
			ExpiresAt: timestamppb.New(pass.ExpiresAt),
		},
	}), nil
}

func (h *AccessHandler) VerifyPass(ctx context.Context, req *connect.Request[accessv1.VerifyPassRequest]) (*connect.Response[accessv1.VerifyPassResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	record, err := h.Service.VerifyPass(ctx, req.Msg.Token, req.Msg.StoreId, req.Msg.DeviceName)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&accessv1.VerifyPassResponse{
		Allowed:      record.Allowed,
		DenialReason: denialReasonProto(record.DenialReason),
		Record:       accessRecordMessage(record),
	}), nil
}

func (h *AccessHandler) ListRecords(ctx context.Context, req *connect.Request[accessv1.ListRecordsRequest]) (*connect.Response[accessv1.ListRecordsResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListRecords(ctx, req.Msg.StoreId, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &accessv1.ListRecordsResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Records = append(res.Records, accessRecordMessage(value))
	}
	return connect.NewResponse(res), nil
}

func accessRecordMessage(value domain.AccessRecord) *accessv1.AccessRecord {
	return &accessv1.AccessRecord{
		Id:           value.ID,
		AccountId:    value.AccountID,
		AccountName:  value.AccountName,
		StoreId:      value.StoreID,
		StoreName:    value.StoreName,
		DeviceName:   value.DeviceName,
		Allowed:      value.Allowed,
		DenialReason: denialReasonProto(value.DenialReason),
		VerifiedAt:   timestamppb.New(value.VerifiedAt),
	}
}

func denialReasonProto(reason domain.AccessDenialReason) accessv1.AccessDenialReason {
	switch reason {
	case domain.DenialInvalidPass:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_INVALID_PASS
	case domain.DenialUnknownPass:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_UNKNOWN_PASS
	case domain.DenialStoreMismatch:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_STORE_MISMATCH
	case domain.DenialExpired:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_EXPIRED
	case domain.DenialAlreadyUsed:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_ALREADY_USED
	case domain.DenialNoValidMembership:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_NO_VALID_MEMBERSHIP
	default:
		return accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_UNSPECIFIED
	}
}
