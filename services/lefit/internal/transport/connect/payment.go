package connectapi

import (
	"context"
	"slices"
	"time"

	"app/infra/go-mongo/pkg/auth"
	paymentv1 "app/services/lefit/gen/lefit/payment/v1"
	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/service"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type PaymentHandler struct {
	Service *service.PaymentService
}

func NewPaymentHandler(svc *service.PaymentService) *PaymentHandler {
	return &PaymentHandler{Service: svc}
}

func (h *PaymentHandler) ListProducts(ctx context.Context, req *connect.Request[paymentv1.ListProductsRequest]) (*connect.Response[paymentv1.ListProductsResponse], error) {
	account, err := auth.RequireAnyRole(ctx, domain.RoleMember, domain.RoleAdmin)
	if err != nil {
		return nil, err
	}
	items, err := h.Service.ListProducts(ctx, req.Msg.StoreId, slices.Contains(account.Roles, domain.RoleAdmin))
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &paymentv1.ListProductsResponse{}
	for _, value := range items {
		res.Products = append(res.Products, productMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *PaymentHandler) CreateProduct(ctx context.Context, req *connect.Request[paymentv1.CreateProductRequest]) (*connect.Response[paymentv1.CreateProductResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.CreateProduct(ctx, req.Msg.StoreId, req.Msg.Name, req.Msg.PriceCents, int(req.Msg.DurationDays), req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.CreateProductResponse{Product: productMessage(value)}), nil
}

func (h *PaymentHandler) UpdateProduct(ctx context.Context, req *connect.Request[paymentv1.UpdateProductRequest]) (*connect.Response[paymentv1.UpdateProductResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.UpdateProduct(ctx, req.Msg.Id, req.Msg.Name, req.Msg.PriceCents, req.Msg.Active)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.UpdateProductResponse{Product: productMessage(value)}), nil
}

func (h *PaymentHandler) CreateOrder(ctx context.Context, req *connect.Request[paymentv1.CreateOrderRequest]) (*connect.Response[paymentv1.CreateOrderResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	value, err := h.Service.CreateOrder(ctx, account.ID, req.Msg.ProductId, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.CreateOrderResponse{Order: orderMessage(value)}), nil
}

func (h *PaymentHandler) InitiatePayment(ctx context.Context, req *connect.Request[paymentv1.InitiatePaymentRequest]) (*connect.Response[paymentv1.InitiatePaymentResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	order, intent, err := h.Service.InitiatePayment(ctx, account.ID, req.Msg.OrderId, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.InitiatePaymentResponse{
		Order:            orderMessage(order),
		Provider:         intent.Provider,
		PaymentReference: intent.Reference,
		ClientPayload:    intent.ClientPayload,
	}), nil
}

func (h *PaymentHandler) SimulateMockPayment(ctx context.Context, req *connect.Request[paymentv1.SimulateMockPaymentRequest]) (*connect.Response[paymentv1.SimulateMockPaymentResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	if req.Msg.Outcome != paymentv1.PaymentOutcome_PAYMENT_OUTCOME_SUCCEEDED && req.Msg.Outcome != paymentv1.PaymentOutcome_PAYMENT_OUTCOME_FAILED {
		return nil, toConnectError(domain.InvalidArgument("outcome must be succeeded or failed"))
	}
	order, err := h.Service.SimulateMockPayment(ctx, account.ID, req.Msg.OrderId, req.Msg.Outcome == paymentv1.PaymentOutcome_PAYMENT_OUTCOME_SUCCEEDED, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.SimulateMockPaymentResponse{Order: orderMessage(order)}), nil
}

func (h *PaymentHandler) CancelOrder(ctx context.Context, req *connect.Request[paymentv1.CancelOrderRequest]) (*connect.Response[paymentv1.CancelOrderResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	order, err := h.Service.CancelOrder(ctx, account.ID, req.Msg.OrderId)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.CancelOrderResponse{Order: orderMessage(order)}), nil
}

func (h *PaymentHandler) RefundOrder(ctx context.Context, req *connect.Request[paymentv1.RefundOrderRequest]) (*connect.Response[paymentv1.RefundOrderResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	order, err := h.Service.RefundOrder(ctx, req.Msg.OrderId)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&paymentv1.RefundOrderResponse{Order: orderMessage(order)}), nil
}

func (h *PaymentHandler) ListMyOrders(ctx context.Context, req *connect.Request[paymentv1.ListMyOrdersRequest]) (*connect.Response[paymentv1.ListMyOrdersResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListMyOrders(ctx, account.ID, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &paymentv1.ListMyOrdersResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Orders = append(res.Orders, orderMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *PaymentHandler) ListOrders(ctx context.Context, req *connect.Request[paymentv1.ListOrdersRequest]) (*connect.Response[paymentv1.ListOrdersResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListOrders(ctx, req.Msg.StoreId, orderStatusFromProto(req.Msg.Status), page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &paymentv1.ListOrdersResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Orders = append(res.Orders, orderMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *PaymentHandler) ListMyCards(ctx context.Context, _ *connect.Request[paymentv1.ListMyCardsRequest]) (*connect.Response[paymentv1.ListMyCardsResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListMyCards(ctx, account.ID)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &paymentv1.ListMyCardsResponse{}
	now := h.Service.Now()
	for _, value := range values {
		res.Cards = append(res.Cards, cardMessage(value, now))
	}
	return connect.NewResponse(res), nil
}

func productMessage(value domain.Product) *paymentv1.MembershipProduct {
	return &paymentv1.MembershipProduct{
		Id:           value.ID,
		StoreId:      value.StoreID,
		StoreName:    value.StoreName,
		Name:         value.Name,
		PriceCents:   value.PriceCents,
		DurationDays: int32(value.DurationDays),
		Active:       value.Active,
	}
}

func orderMessage(value domain.Order) *paymentv1.MembershipOrder {
	status := map[domain.OrderStatus]paymentv1.OrderStatus{
		domain.OrderPending:   paymentv1.OrderStatus_ORDER_STATUS_PENDING,
		domain.OrderPaid:      paymentv1.OrderStatus_ORDER_STATUS_PAID,
		domain.OrderRefunded:  paymentv1.OrderStatus_ORDER_STATUS_REFUNDED,
		domain.OrderCancelled: paymentv1.OrderStatus_ORDER_STATUS_CANCELLED,
	}[value.Status]
	msg := &paymentv1.MembershipOrder{
		Id:               value.ID,
		AccountId:        value.AccountID,
		ProductId:        value.ProductID,
		ProductName:      value.ProductName,
		StoreId:          value.StoreID,
		StoreName:        value.StoreName,
		PriceCents:       value.PriceCents,
		Status:           status,
		PaymentProvider:  value.PaymentProvider,
		PaymentReference: value.PaymentReference,
		CreatedAt:        timestamppb.New(value.CreatedAt),
		RefundOwedDays:   int32(value.RefundOwedDays),
	}
	if value.PaidAt != nil {
		msg.PaidAt = timestamppb.New(*value.PaidAt)
	}
	if value.RefundedAt != nil {
		msg.RefundedAt = timestamppb.New(*value.RefundedAt)
	}
	return msg
}

func cardMessage(value domain.Card, now time.Time) *paymentv1.MembershipCard {
	status := paymentv1.CardStatus_CARD_STATUS_ACTIVE
	if value.Status == domain.CardRefunded {
		status = paymentv1.CardStatus_CARD_STATUS_REFUNDED
	} else if !value.IsActiveAt(now) {
		status = paymentv1.CardStatus_CARD_STATUS_EXPIRED
	}
	return &paymentv1.MembershipCard{
		Id:        value.ID,
		StoreId:   value.StoreID,
		StoreName: value.StoreName,
		StartsAt:  timestamppb.New(value.StartsAt),
		ExpiresAt: timestamppb.New(value.ExpiresAt),
		Status:    status,
		OwedDays:  int32(value.OwedDays),
	}
}

func orderStatusFromProto(value paymentv1.OrderStatus) domain.OrderStatus {
	switch value {
	case paymentv1.OrderStatus_ORDER_STATUS_PENDING:
		return domain.OrderPending
	case paymentv1.OrderStatus_ORDER_STATUS_PAID:
		return domain.OrderPaid
	case paymentv1.OrderStatus_ORDER_STATUS_REFUNDED:
		return domain.OrderRefunded
	case paymentv1.OrderStatus_ORDER_STATUS_CANCELLED:
		return domain.OrderCancelled
	default:
		return ""
	}
}
