package lefitapi

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"time"

	paymentv1 "app/infra/go-mongo/gen/lefit/payment/v1"
	"app/infra/go-mongo/internal/lefit"
	basestore "app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type PaymentProvider interface {
	Name() string
	Charge(context.Context, lefit.Order, string, string) (string, error)
}

type MockPayment struct{}

func (MockPayment) Name() string { return "mock" }
func (MockPayment) Charge(_ context.Context, order lefit.Order, outcome, key string) (string, error) {
	if outcome == "failed" {
		return "", connect.NewError(connect.CodeFailedPrecondition, errors.New("mock payment failed"))
	}
	if outcome != "success" {
		return "", connect.NewError(connect.CodeInvalidArgument, errors.New("mock outcome must be success or failed"))
	}
	return fmt.Sprintf("mock_%x", sha256.Sum256([]byte(order.ID+":"+key))), nil
}

type PaymentService struct {
	Accounts basestore.Store
	Data     lefit.Database
	Payments PaymentProvider
	Now      func() time.Time
}

func NewPayment(accounts basestore.Store, data lefit.Database, payments PaymentProvider) *PaymentService {
	return &PaymentService{Accounts: accounts, Data: data, Payments: payments, Now: time.Now}
}

func (s *PaymentService) ListProducts(ctx context.Context, request *connect.Request[paymentv1.ListProductsRequest]) (*connect.Response[paymentv1.ListProductsResponse], error) {
	account, err := authenticateEither(ctx, s.Accounts, request.Header(), s.Now())
	if err != nil {
		return nil, err
	}
	response := &paymentv1.ListProductsResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListProducts(request.Msg.StoreId)
		if err != nil {
			return err
		}
		for _, value := range values {
			if value.Active || hasAdmin(account) {
				response.Products = append(response.Products, productMessage(value))
			}
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *PaymentService) CreateProduct(ctx context.Context, request *connect.Request[paymentv1.CreateProductRequest]) (*connect.Response[paymentv1.MembershipProduct], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	name, err := required(request.Msg.Name, "product name", 100)
	if err != nil {
		return nil, err
	}
	if request.Msg.PriceCents <= 0 || request.Msg.DurationDays != 30 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("only paid, fixed 30-day products are supported"))
	}
	var value lefit.Product
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		store, err := repository.StoreByID(request.Msg.StoreId)
		if err != nil {
			return err
		}
		value = lefit.Product{ID: newID(), StoreID: store.ID, StoreName: store.Name, Name: name, PriceCents: request.Msg.PriceCents, DurationDays: 30, Active: true}
		return repository.InsertProduct(value)
	})
	return connect.NewResponse(productMessage(value)), domainError(err)
}
func (s *PaymentService) UpdateProduct(ctx context.Context, request *connect.Request[paymentv1.UpdateProductRequest]) (*connect.Response[paymentv1.MembershipProduct], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	name, err := required(request.Msg.Name, "product name", 100)
	if err != nil {
		return nil, err
	}
	if request.Msg.PriceCents <= 0 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("price must be positive"))
	}
	var value lefit.Product
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		product, err := repository.ProductByID(request.Msg.Id)
		if err != nil {
			return err
		}
		product.Name, product.PriceCents, product.Active = name, request.Msg.PriceCents, request.Msg.Active
		value = product
		return repository.UpdateProduct(product)
	})
	return connect.NewResponse(productMessage(value)), domainError(err)
}
func (s *PaymentService) CreateOrder(ctx context.Context, request *connect.Request[paymentv1.CreateOrderRequest]) (*connect.Response[paymentv1.MembershipOrder], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	key, err := idempotencyKey(request.Msg.IdempotencyKey)
	if err != nil {
		return nil, err
	}
	var value lefit.Order
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		if existing, err := repository.OrderByIdempotency(account.ID, key); err == nil {
			if existing.ProductID != request.Msg.ProductId {
				return connect.NewError(connect.CodeAlreadyExists, errors.New("idempotency key belongs to another order"))
			}
			value = existing
			return nil
		} else if !errors.Is(err, lefit.ErrNotFound) {
			return err
		}
		product, err := repository.ProductByID(request.Msg.ProductId)
		if err != nil {
			return err
		}
		if !product.Active {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("membership product is not available"))
		}
		value = lefit.Order{ID: newID(), AccountID: account.ID, ProductID: product.ID, ProductName: product.Name, StoreID: product.StoreID, StoreName: product.StoreName, PriceCents: product.PriceCents, DurationDays: product.DurationDays, Status: lefit.OrderPending, IdempotencyKey: key, CreatedAt: s.Now().UTC()}
		return repository.InsertOrder(value)
	})
	if errors.Is(err, lefit.ErrConflict) {
		lookupErr := s.Data.View(ctx, func(repository lefit.Repository) error {
			existing, err := repository.OrderByIdempotency(account.ID, key)
			if err == nil && existing.ProductID == request.Msg.ProductId {
				value = existing
			}
			return err
		})
		if lookupErr == nil && value.ID != "" {
			err = nil
		}
	}
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(orderMessage(value)), nil
}
func (s *PaymentService) PayOrder(ctx context.Context, request *connect.Request[paymentv1.PayOrderRequest]) (*connect.Response[paymentv1.MembershipOrder], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	key, err := idempotencyKey(request.Msg.IdempotencyKey)
	if err != nil {
		return nil, err
	}
	if s.Payments.Name() != "mock" {
		return nil, connect.NewError(connect.CodeUnimplemented, errors.New("client payment confirmation is disabled for real payment providers"))
	}
	var order lefit.Order
	if err := s.Data.View(ctx, func(repository lefit.Repository) error {
		value, err := repository.OrderByID(request.Msg.OrderId)
		if err != nil {
			return err
		}
		if value.AccountID != account.ID {
			return connect.NewError(connect.CodeNotFound, errors.New("order not found"))
		}
		order = value
		return nil
	}); err != nil {
		return nil, domainError(err)
	}
	if order.Status == lefit.OrderPaid {
		return connect.NewResponse(orderMessage(order)), nil
	}
	if order.Status != lefit.OrderPending {
		return nil, connect.NewError(connect.CodeFailedPrecondition, errors.New("only pending orders can be paid"))
	}
	reference, err := s.Payments.Charge(ctx, order, request.Msg.MockOutcome, key)
	if err != nil {
		return nil, domainError(err)
	}
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		current, err := repository.OrderByID(order.ID)
		if err != nil {
			return err
		}
		if current.Status == lefit.OrderPaid {
			order = current
			return nil
		}
		if current.Status != lefit.OrderPending {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("order is no longer payable"))
		}
		now := s.Now().UTC()
		current.Status = lefit.OrderPaid
		current.PaymentProvider = s.Payments.Name()
		current.PaymentReference = reference
		current.PaidAt = &now
		if err := repository.UpdateOrder(current); err != nil {
			return err
		}
		card, err := repository.CardByAccountStore(account.ID, current.StoreID)
		if errors.Is(err, lefit.ErrNotFound) {
			card = lefit.Card{ID: newID(), AccountID: account.ID, StoreID: current.StoreID, StoreName: current.StoreName, StartsAt: now, ExpiresAt: now.AddDate(0, 0, current.DurationDays), Status: lefit.CardActive, UpdatedAt: now}
			if err := repository.InsertCard(card); err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else {
			base := now
			if card.Status == lefit.CardActive && card.ExpiresAt.After(now) {
				base = card.ExpiresAt
			}
			card.StartsAt = now
			card.ExpiresAt = base.AddDate(0, 0, current.DurationDays)
			card.Status = lefit.CardActive
			card.UpdatedAt = now
			if err := repository.UpdateCard(card); err != nil {
				return err
			}
		}
		order = current
		return nil
	})
	return connect.NewResponse(orderMessage(order)), domainError(err)
}
func (s *PaymentService) CancelOrder(ctx context.Context, request *connect.Request[paymentv1.CancelOrderRequest]) (*connect.Response[paymentv1.MembershipOrder], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	var order lefit.Order
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		current, err := repository.OrderByID(request.Msg.OrderId)
		if err != nil {
			return err
		}
		if current.AccountID != account.ID {
			return connect.NewError(connect.CodeNotFound, errors.New("order not found"))
		}
		if current.Status == lefit.OrderCancelled {
			order = current
			return nil
		}
		if current.Status != lefit.OrderPending {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("only pending orders can be cancelled"))
		}
		current.Status = lefit.OrderCancelled
		order = current
		return repository.UpdateOrder(current)
	})
	return connect.NewResponse(orderMessage(order)), domainError(err)
}
func (s *PaymentService) RefundOrder(ctx context.Context, request *connect.Request[paymentv1.RefundOrderRequest]) (*connect.Response[paymentv1.MembershipOrder], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	var order lefit.Order
	err := s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		current, err := repository.OrderByID(request.Msg.OrderId)
		if err != nil {
			return err
		}
		if current.Status == lefit.OrderRefunded {
			order = current
			return nil
		}
		if current.Status != lefit.OrderPaid {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("only paid orders can be fully refunded"))
		}
		now := s.Now().UTC()
		current.Status = lefit.OrderRefunded
		current.RefundedAt = &now
		if err := repository.UpdateOrder(current); err != nil {
			return err
		}
		card, err := repository.CardByAccountStore(current.AccountID, current.StoreID)
		if err != nil {
			return err
		}
		card.Status = lefit.CardRefunded
		card.ExpiresAt = now
		card.UpdatedAt = now
		if err := repository.UpdateCard(card); err != nil {
			return err
		}
		bookings, err := repository.ActiveBookingsByAccountStore(current.AccountID, current.StoreID)
		if err != nil {
			return err
		}
		for _, booking := range bookings {
			if !booking.StartsAt.After(now) {
				continue
			}
			booking.Status = lefit.BookingCancelled
			booking.CancellationReason = "membership_refund"
			booking.CancelledAt = &now
			if err := repository.UpdateBooking(booking); err != nil {
				return err
			}
			if err := repository.ReleaseCapacity(booking.SessionID); err != nil {
				return err
			}
		}
		order = current
		return nil
	})
	return connect.NewResponse(orderMessage(order)), domainError(err)
}
func (s *PaymentService) ListMyOrders(ctx context.Context, request *connect.Request[paymentv1.ListMyOrdersRequest]) (*connect.Response[paymentv1.ListMyOrdersResponse], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	response := &paymentv1.ListMyOrdersResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListOrdersByAccount(account.ID)
		if err != nil {
			return err
		}
		for _, value := range values {
			response.Orders = append(response.Orders, orderMessage(value))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *PaymentService) ListOrders(ctx context.Context, request *connect.Request[paymentv1.ListOrdersRequest]) (*connect.Response[paymentv1.ListOrdersResponse], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	response := &paymentv1.ListOrdersResponse{}
	err := s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListOrders(request.Msg.StoreId, orderStatus(request.Msg.Status))
		if err != nil {
			return err
		}
		for _, value := range values {
			response.Orders = append(response.Orders, orderMessage(value))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *PaymentService) ListMyCards(ctx context.Context, request *connect.Request[paymentv1.ListMyCardsRequest]) (*connect.Response[paymentv1.ListMyCardsResponse], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	response := &paymentv1.ListMyCardsResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListCardsByAccount(account.ID)
		if err != nil {
			return err
		}
		for _, value := range values {
			response.Cards = append(response.Cards, cardMessage(value, s.Now()))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}

func hasAdmin(account basestore.Account) bool {
	for _, role := range account.Roles {
		if role == RoleAdmin {
			return true
		}
	}
	return false
}
func productMessage(value lefit.Product) *paymentv1.MembershipProduct {
	return &paymentv1.MembershipProduct{Id: value.ID, StoreId: value.StoreID, StoreName: value.StoreName, Name: value.Name, PriceCents: value.PriceCents, DurationDays: int32(value.DurationDays), Active: value.Active}
}
func orderMessage(value lefit.Order) *paymentv1.MembershipOrder {
	status := map[lefit.OrderStatus]paymentv1.OrderStatus{lefit.OrderPending: paymentv1.OrderStatus_ORDER_STATUS_PENDING, lefit.OrderPaid: paymentv1.OrderStatus_ORDER_STATUS_PAID, lefit.OrderRefunded: paymentv1.OrderStatus_ORDER_STATUS_REFUNDED, lefit.OrderCancelled: paymentv1.OrderStatus_ORDER_STATUS_CANCELLED}[value.Status]
	message := &paymentv1.MembershipOrder{Id: value.ID, AccountId: value.AccountID, ProductId: value.ProductID, ProductName: value.ProductName, StoreId: value.StoreID, StoreName: value.StoreName, PriceCents: value.PriceCents, Status: status, PaymentProvider: value.PaymentProvider, PaymentReference: value.PaymentReference, CreatedAt: timestamppb.New(value.CreatedAt)}
	if value.PaidAt != nil {
		message.PaidAt = timestamppb.New(*value.PaidAt)
	}
	if value.RefundedAt != nil {
		message.RefundedAt = timestamppb.New(*value.RefundedAt)
	}
	return message
}
func cardMessage(value lefit.Card, now time.Time) *paymentv1.MembershipCard {
	status := paymentv1.CardStatus_CARD_STATUS_ACTIVE
	if value.Status == lefit.CardRefunded {
		status = paymentv1.CardStatus_CARD_STATUS_REFUNDED
	} else if !value.ExpiresAt.After(now) {
		status = paymentv1.CardStatus_CARD_STATUS_EXPIRED
	}
	return &paymentv1.MembershipCard{Id: value.ID, StoreId: value.StoreID, StoreName: value.StoreName, StartsAt: timestamppb.New(value.StartsAt), ExpiresAt: timestamppb.New(value.ExpiresAt), Status: status}
}
func orderStatus(value paymentv1.OrderStatus) lefit.OrderStatus {
	switch value {
	case paymentv1.OrderStatus_ORDER_STATUS_PENDING:
		return lefit.OrderPending
	case paymentv1.OrderStatus_ORDER_STATUS_PAID:
		return lefit.OrderPaid
	case paymentv1.OrderStatus_ORDER_STATUS_REFUNDED:
		return lefit.OrderRefunded
	case paymentv1.OrderStatus_ORDER_STATUS_CANCELLED:
		return lefit.OrderCancelled
	default:
		return ""
	}
}
