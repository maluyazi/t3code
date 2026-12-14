package service

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"app/services/lefit/internal/domain"
)

type PaymentIntent struct {
	Provider      string
	Reference     string
	ClientPayload string
}

type PaymentWebhookEvent struct {
	Provider       string
	OrderID        string
	Reference      string
	IdempotencyKey string
	Succeeded      bool
}

type PaymentProvider interface {
	Name() string
	IsMock() bool
	CreatePayment(ctx context.Context, order domain.Order, idempotencyKey string) (PaymentIntent, error)
	ParseWebhook(r *http.Request) (PaymentWebhookEvent, error)
}

type MockPaymentProvider struct {
	WebhookSecret string
}

func (MockPaymentProvider) Name() string { return "mock" }
func (MockPaymentProvider) IsMock() bool { return true }

func (MockPaymentProvider) CreatePayment(_ context.Context, order domain.Order, key string) (PaymentIntent, error) {
	ref := fmt.Sprintf("mock_%x", sha256.Sum256([]byte(order.ID+":"+key)))
	payload, _ := json.Marshal(map[string]any{
		"mode":      "mock",
		"orderId":   order.ID,
		"reference": ref,
	})
	return PaymentIntent{Provider: "mock", Reference: ref, ClientPayload: string(payload)}, nil
}

func (p MockPaymentProvider) ParseWebhook(r *http.Request) (PaymentWebhookEvent, error) {
	secret := strings.TrimSpace(p.WebhookSecret)
	if secret == "" {
		return PaymentWebhookEvent{}, domain.PermissionDenied("mock webhook endpoint is disabled; configure MOCK_WEBHOOK_SECRET to enable it")
	}
	provided := r.Header.Get("X-Webhook-Secret")
	if subtle.ConstantTimeCompare([]byte(provided), []byte(secret)) != 1 {
		return PaymentWebhookEvent{}, domain.PermissionDenied("invalid webhook secret")
	}
	var body struct {
		OrderID        string `json:"orderId"`
		Reference      string `json:"reference"`
		IdempotencyKey string `json:"idempotencyKey"`
		Outcome        string `json:"outcome"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		return PaymentWebhookEvent{}, domain.InvalidArgument("invalid webhook payload")
	}
	if body.OrderID == "" || (body.Outcome != "succeeded" && body.Outcome != "failed") {
		return PaymentWebhookEvent{}, domain.InvalidArgument("orderId and outcome (succeeded|failed) are required")
	}
	ref := body.Reference
	if ref == "" {
		ref = fmt.Sprintf("mock_%x", sha256.Sum256([]byte(body.OrderID+":"+body.IdempotencyKey)))
	}
	return PaymentWebhookEvent{
		Provider:       "mock",
		OrderID:        body.OrderID,
		Reference:      ref,
		IdempotencyKey: body.IdempotencyKey,
		Succeeded:      body.Outcome == "succeeded",
	}, nil
}

// UnconfiguredPaymentProvider guards real channels (such as WeChat Pay) when
// merchant credentials have not been configured, refusing to fake success.
type UnconfiguredPaymentProvider struct{ ProviderName string }

func (p UnconfiguredPaymentProvider) Name() string { return p.ProviderName }
func (UnconfiguredPaymentProvider) IsMock() bool   { return false }
func (p UnconfiguredPaymentProvider) CreatePayment(context.Context, domain.Order, string) (PaymentIntent, error) {
	return PaymentIntent{}, domain.Unimplemented(fmt.Sprintf("payment provider %q is not configured with merchant credentials", p.ProviderName))
}
func (p UnconfiguredPaymentProvider) ParseWebhook(*http.Request) (PaymentWebhookEvent, error) {
	return PaymentWebhookEvent{}, domain.Unimplemented(fmt.Sprintf("payment provider %q webhook verification is not configured", p.ProviderName))
}

type PaymentService struct {
	UOW      domain.UnitOfWork
	Provider PaymentProvider
	Now      func() time.Time
}

func NewPaymentService(uow domain.UnitOfWork, provider PaymentProvider) *PaymentService {
	return &PaymentService{UOW: uow, Provider: provider, Now: time.Now}
}

func (s *PaymentService) ListProducts(ctx context.Context, storeID string, includeInactive bool) ([]domain.Product, error) {
	items, err := s.UOW.Payments().ListProducts(ctx, storeID)
	if err != nil {
		return nil, err
	}
	if includeInactive {
		return items, nil
	}
	active := make([]domain.Product, 0, len(items))
	for _, item := range items {
		if item.Active {
			active = append(active, item)
		}
	}
	return active, nil
}

func (s *PaymentService) CreateProduct(ctx context.Context, storeID, name string, priceCents int64, durationDays int, idempotencyKey string) (domain.Product, error) {
	name, err := required(name, "product name", 100)
	if err != nil {
		return domain.Product{}, err
	}
	if priceCents <= 0 || durationDays != 30 {
		return domain.Product{}, domain.InvalidArgument("only paid, fixed 30-day products are supported")
	}
	key, err := optionalIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Product{}, err
	}
	if key != "" {
		if existing, err := s.UOW.Payments().ProductByIdempotency(ctx, key); err == nil {
			return existing, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return domain.Product{}, err
		}
	}
	store, err := s.UOW.Catalog().StoreByID(ctx, storeID)
	if err != nil {
		return domain.Product{}, err
	}
	value := domain.Product{
		ID:             newID(),
		StoreID:        store.ID,
		StoreName:      store.Name,
		Name:           name,
		PriceCents:     priceCents,
		DurationDays:   durationDays,
		Active:         true,
		IdempotencyKey: key,
	}
	if err := s.UOW.Payments().InsertProduct(ctx, value); err != nil {
		if errors.Is(err, domain.ErrConflict) && key != "" {
			if existing, lookupErr := s.UOW.Payments().ProductByIdempotency(ctx, key); lookupErr == nil {
				return existing, nil
			}
		}
		return domain.Product{}, err
	}
	return value, nil
}

func (s *PaymentService) UpdateProduct(ctx context.Context, id, name string, priceCents int64, active bool) (domain.Product, error) {
	name, err := required(name, "product name", 100)
	if err != nil {
		return domain.Product{}, err
	}
	if priceCents <= 0 {
		return domain.Product{}, domain.InvalidArgument("price must be positive")
	}
	product, err := s.UOW.Payments().ProductByID(ctx, id)
	if err != nil {
		return domain.Product{}, err
	}
	product.Name, product.PriceCents, product.Active = name, priceCents, active
	if err := s.UOW.Payments().UpdateProduct(ctx, product); err != nil {
		return domain.Product{}, err
	}
	return product, nil
}

func (s *PaymentService) CreateOrder(ctx context.Context, accountID, productID, idempotencyKey string) (domain.Order, error) {
	key, err := requiredIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Order{}, err
	}
	if existing, err := s.UOW.Payments().OrderByIdempotency(ctx, accountID, key); err == nil {
		if existing.ProductID != productID {
			return domain.Order{}, domain.AlreadyExists("idempotency key belongs to another order")
		}
		return existing, nil
	} else if !errors.Is(err, domain.ErrNotFound) {
		return domain.Order{}, err
	}
	product, err := s.UOW.Payments().ProductByID(ctx, productID)
	if err != nil {
		return domain.Order{}, err
	}
	if !product.Active {
		return domain.Order{}, domain.FailedPrecondition("membership product is not available")
	}
	value := domain.Order{
		ID:             newID(),
		AccountID:      accountID,
		ProductID:      product.ID,
		ProductName:    product.Name,
		StoreID:        product.StoreID,
		StoreName:      product.StoreName,
		PriceCents:     product.PriceCents,
		DurationDays:   product.DurationDays,
		Status:         domain.OrderPending,
		IdempotencyKey: key,
		CreatedAt:      s.Now().UTC(),
	}
	if err := s.UOW.Payments().InsertOrder(ctx, value); err != nil {
		if errors.Is(err, domain.ErrConflict) {
			if existing, lookupErr := s.UOW.Payments().OrderByIdempotency(ctx, accountID, key); lookupErr == nil && existing.ProductID == productID {
				return existing, nil
			}
		}
		return domain.Order{}, err
	}
	return value, nil
}

func (s *PaymentService) InitiatePayment(ctx context.Context, accountID, orderID, idempotencyKey string) (domain.Order, PaymentIntent, error) {
	key, err := requiredIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Order{}, PaymentIntent{}, err
	}
	order, err := s.UOW.Payments().OrderByID(ctx, orderID)
	if err != nil {
		return domain.Order{}, PaymentIntent{}, err
	}
	if order.AccountID != accountID {
		return domain.Order{}, PaymentIntent{}, domain.NotFound("order not found")
	}
	if order.Status == domain.OrderPaid {
		return order, PaymentIntent{Provider: order.PaymentProvider, Reference: order.PaymentReference}, nil
	}
	if order.Status != domain.OrderPending {
		return domain.Order{}, PaymentIntent{}, domain.FailedPrecondition("only pending orders can initiate payment")
	}
	intent, err := s.Provider.CreatePayment(ctx, order, key)
	if err != nil {
		return domain.Order{}, PaymentIntent{}, err
	}
	updated, err := s.UOW.Payments().SetOrderPaymentIntent(ctx, order.ID, intent.Provider, intent.Reference)
	if errors.Is(err, domain.ErrConflict) {
		latest, lookupErr := s.UOW.Payments().OrderByID(ctx, orderID)
		if lookupErr != nil {
			return domain.Order{}, PaymentIntent{}, lookupErr
		}
		if latest.Status == domain.OrderPaid {
			return latest, PaymentIntent{Provider: latest.PaymentProvider, Reference: latest.PaymentReference}, nil
		}
		return domain.Order{}, PaymentIntent{}, domain.FailedPrecondition("only pending orders can initiate payment")
	}
	if err != nil {
		return domain.Order{}, PaymentIntent{}, err
	}
	return updated, intent, nil
}

func (s *PaymentService) SimulateMockPayment(ctx context.Context, accountID, orderID string, succeeded bool, idempotencyKey string) (domain.Order, error) {
	if !s.Provider.IsMock() {
		return domain.Order{}, domain.Unimplemented("simulated payment confirmation is disabled for real payment providers")
	}
	key, err := requiredIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Order{}, err
	}
	order, err := s.UOW.Payments().OrderByID(ctx, orderID)
	if err != nil {
		return domain.Order{}, err
	}
	if order.AccountID != accountID {
		return domain.Order{}, domain.NotFound("order not found")
	}
	providerName := s.Provider.Name()
	ref := order.PaymentReference
	if ref == "" {
		intent, err := s.Provider.CreatePayment(ctx, order, key)
		if err != nil {
			return domain.Order{}, err
		}
		providerName, ref = intent.Provider, intent.Reference
	}
	return s.HandlePaymentWebhook(ctx, PaymentWebhookEvent{
		Provider:       providerName,
		OrderID:        order.ID,
		Reference:      ref,
		IdempotencyKey: key,
		Succeeded:      succeeded,
	})
}

func (s *PaymentService) HandlePaymentWebhook(ctx context.Context, event PaymentWebhookEvent) (domain.Order, error) {
	if event.Provider != s.Provider.Name() {
		return domain.Order{}, domain.InvalidArgument("payment provider mismatch")
	}
	initial, err := s.UOW.Payments().OrderByID(ctx, event.OrderID)
	if err != nil {
		return domain.Order{}, err
	}
	if !event.Succeeded {
		// Acknowledge failed payment notifications with 200 OK while keeping pending orders payable.
		return initial, nil
	}
	if err := s.UOW.EnsureAccountLock(ctx, initial.AccountID); err != nil {
		return domain.Order{}, err
	}
	var order domain.Order
	err = s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Payments().OrderByID(txCtx, event.OrderID)
		if err != nil {
			return err
		}
		if err := repos.AcquireAccountLock(txCtx, current.AccountID); err != nil {
			return err
		}
		if current.Status == domain.OrderPaid {
			order = current
			return nil
		}
		if current.Status != domain.OrderPending {
			return domain.FailedPrecondition("order is no longer payable")
		}
		if current.PaymentReference != "" && event.Reference != "" && current.PaymentReference != event.Reference {
			return domain.InvalidArgument("payment reference mismatch")
		}
		now := s.Now().UTC()
		current.Status = domain.OrderPaid
		current.PaymentProvider = event.Provider
		if event.Reference != "" {
			current.PaymentReference = event.Reference
		}
		current.PaidAt = &now
		if err := repos.Payments().UpdateOrder(txCtx, current); err != nil {
			return err
		}
		card, err := repos.Payments().CardByAccountStore(txCtx, current.AccountID, current.StoreID)
		if errors.Is(err, domain.ErrNotFound) {
			card = domain.Card{
				ID:        newID(),
				AccountID: current.AccountID,
				StoreID:   current.StoreID,
				StoreName: current.StoreName,
				StartsAt:  now,
				ExpiresAt: now.AddDate(0, 0, current.DurationDays),
				Status:    domain.CardActive,
				UpdatedAt: now,
			}
			if err := repos.Payments().InsertCard(txCtx, card); err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else {
			if card.IsActiveAt(now) {
				card.ExpiresAt = card.ExpiresAt.AddDate(0, 0, current.DurationDays)
			} else {
				card.StartsAt = now
				card.ExpiresAt = now.AddDate(0, 0, current.DurationDays)
				card.Status = domain.CardActive
			}
			card.UpdatedAt = now
			if err := repos.Payments().UpdateCard(txCtx, card); err != nil {
				return err
			}
		}
		order = current
		return nil
	})
	return order, err
}

func (s *PaymentService) CancelOrder(ctx context.Context, accountID, orderID string) (domain.Order, error) {
	var order domain.Order
	err := s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Payments().OrderByID(txCtx, orderID)
		if err != nil {
			return err
		}
		if current.AccountID != accountID {
			return domain.NotFound("order not found")
		}
		if current.Status == domain.OrderCancelled {
			order = current
			return nil
		}
		if current.Status != domain.OrderPending {
			return domain.FailedPrecondition("only pending orders can be cancelled")
		}
		current.Status = domain.OrderCancelled
		if err := repos.Payments().UpdateOrder(txCtx, current); err != nil {
			return err
		}
		order = current
		return nil
	})
	return order, err
}

func (s *PaymentService) RefundOrder(ctx context.Context, orderID string) (domain.Order, error) {
	initial, err := s.UOW.Payments().OrderByID(ctx, orderID)
	if err != nil {
		return domain.Order{}, err
	}
	if err := s.UOW.EnsureAccountLock(ctx, initial.AccountID); err != nil {
		return domain.Order{}, err
	}
	var order domain.Order
	err = s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Payments().OrderByID(txCtx, orderID)
		if err != nil {
			return err
		}
		if err := repos.AcquireAccountLock(txCtx, current.AccountID); err != nil {
			return err
		}
		if current.Status == domain.OrderRefunded {
			order = current
			return nil
		}
		if current.Status != domain.OrderPaid {
			return domain.FailedPrecondition("only paid orders can be refunded")
		}
		now := s.Now().UTC()
		owedDays := 0
		var updatedCard *domain.Card
		card, err := repos.Payments().CardByAccountStore(txCtx, current.AccountID, current.StoreID)
		if err == nil {
			deductedExpiresAt := card.ExpiresAt.AddDate(0, 0, -current.DurationDays)
			if card.Status == domain.CardActive && deductedExpiresAt.After(now) {
				// Deduct this order's days from the extended expiry; remaining active days stay valid.
				card.ExpiresAt = deductedExpiresAt
				card.UpdatedAt = now
			} else {
				// Coverage for this order has already taken effect (or card already terminated):
				// immediately revoke remaining access and record owed days.
				if now.After(deductedExpiresAt) {
					owedDays = int(math.Ceil(now.Sub(deductedExpiresAt).Hours() / 24))
					if owedDays > current.DurationDays {
						owedDays = current.DurationDays
					}
				}
				card.Status = domain.CardRefunded
				card.ExpiresAt = now
				card.OwedDays += owedDays
				card.UpdatedAt = now
			}
			if err := repos.Payments().UpdateCard(txCtx, card); err != nil {
				return err
			}
			updatedCard = &card
		} else if !errors.Is(err, domain.ErrNotFound) {
			return err
		}
		current.Status = domain.OrderRefunded
		current.RefundedAt = &now
		current.RefundOwedDays = owedDays
		if err := repos.Payments().UpdateOrder(txCtx, current); err != nil {
			return err
		}
		bookings, err := repos.Bookings().ActiveBookingsByAccountStore(txCtx, current.AccountID, current.StoreID)
		if err != nil {
			return err
		}
		for _, booking := range bookings {
			if !booking.StartsAt.After(now) {
				continue
			}
			if updatedCard != nil && updatedCard.IsActiveAt(booking.StartsAt) {
				continue
			}
			booking.Status = domain.BookingCancelled
			booking.CancellationReason = domain.CancelReasonMembershipRefund
			booking.CancelledAt = &now
			if err := repos.Bookings().UpdateBooking(txCtx, booking); err != nil {
				return err
			}
			if err := repos.Catalog().ReleaseCapacity(txCtx, booking.SessionID); err != nil {
				return err
			}
		}
		order = current
		return nil
	})
	return order, err
}

func (s *PaymentService) ListMyOrders(ctx context.Context, accountID string, page domain.Page) ([]domain.Order, error) {
	return s.UOW.Payments().ListOrdersByAccount(ctx, accountID, page)
}

func (s *PaymentService) ListOrders(ctx context.Context, storeID string, status domain.OrderStatus, page domain.Page) ([]domain.Order, error) {
	return s.UOW.Payments().ListOrders(ctx, storeID, status, page)
}

func (s *PaymentService) ListMyCards(ctx context.Context, accountID string) ([]domain.Card, error) {
	return s.UOW.Payments().ListCardsByAccount(ctx, accountID)
}
