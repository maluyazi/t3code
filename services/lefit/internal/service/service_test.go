package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/repository/memory"
	"app/services/lefit/internal/service"
)

func TestCancelSessionRejectsStartedSession(t *testing.T) {
	ctx := context.Background()
	uow := memory.NewStore()
	now := time.Date(2026, 6, 1, 10, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }

	bookingSvc := service.NewBookingService(uow)
	bookingSvc.Now = clock
	paymentSvc := service.NewPaymentService(uow, service.MockPaymentProvider{WebhookSecret: "secret"})
	paymentSvc.Now = clock

	store, err := bookingSvc.CreateStore(ctx, "Central", "1 Main St", "")
	if err != nil {
		t.Fatal(err)
	}
	course, err := bookingSvc.CreateCourse(ctx, "Spin", "Cardio ride", "Alex", "Pro coach", "")
	if err != nil {
		t.Fatal(err)
	}
	product, err := paymentSvc.CreateProduct(ctx, store.ID, "30d", 19900, 30, "")
	if err != nil {
		t.Fatal(err)
	}
	order, err := paymentSvc.CreateOrder(ctx, "member-1", product.ID, "order-key-0001")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := paymentSvc.SimulateMockPayment(ctx, "member-1", order.ID, true, "pay-key-00001"); err != nil {
		t.Fatal(err)
	}

	session, err := bookingSvc.CreateSession(ctx, course.ID, store.ID, now.Add(time.Hour), now.Add(2*time.Hour), 10, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := bookingSvc.CreateBooking(ctx, "member-1", session.ID, "book-key-0001"); err != nil {
		t.Fatal(err)
	}

	// Advance past class end: CancelSession must fail and preserve completed booking.
	now = now.Add(3 * time.Hour)
	_, err = bookingSvc.CancelSession(ctx, session.ID)
	var domainErr *domain.DomainError
	if !errors.As(err, &domainErr) || domainErr.Kind != domain.ErrFailedPrecondition {
		t.Fatalf("expected FailedPrecondition cancelling started session, got %v", err)
	}
	bookings, err := bookingSvc.ListMyBookings(ctx, "member-1", domain.Page{Limit: 10})
	if err != nil || len(bookings) != 1 || bookings[0].EffectiveStatus(now) != domain.BookingCompleted {
		t.Fatalf("expected completed booking preserved, got %#v (%v)", bookings, err)
	}
}

func TestRenewalPreservesStartsAtAndInitiatePaymentDoesNotOverwritePaid(t *testing.T) {
	ctx := context.Background()
	uow := memory.NewStore()
	start := time.Date(2026, 6, 1, 9, 0, 0, 0, time.UTC)
	now := start
	clock := func() time.Time { return now }

	bookingSvc := service.NewBookingService(uow)
	bookingSvc.Now = clock
	paymentSvc := service.NewPaymentService(uow, service.MockPaymentProvider{WebhookSecret: "secret"})
	paymentSvc.Now = clock

	store, _ := bookingSvc.CreateStore(ctx, "Central", "1 Main St", "")
	product, _ := paymentSvc.CreateProduct(ctx, store.ID, "30d", 19900, 30, "")

	ord1, _ := paymentSvc.CreateOrder(ctx, "m1", product.ID, "ord-1-000001")
	ord1, intent, err := paymentSvc.InitiatePayment(ctx, "m1", ord1.ID, "init-1-00001")
	if err != nil {
		t.Fatal(err)
	}
	paid1, err := paymentSvc.SimulateMockPayment(ctx, "m1", ord1.ID, true, "sim-1-000001")
	if err != nil {
		t.Fatal(err)
	}
	if paid1.PaymentReference != intent.Reference {
		t.Fatalf("SimulateMockPayment should preserve initiated reference %q, got %q", intent.Reference, paid1.PaymentReference)
	}

	// Calling InitiatePayment again on paid order must not revert status or PaidAt.
	afterInit, _, err := paymentSvc.InitiatePayment(ctx, "m1", ord1.ID, "init-1-retry")
	if err != nil || afterInit.Status != domain.OrderPaid || afterInit.PaidAt == nil {
		t.Fatalf("expected paid order intact, got %#v (%v)", afterInit, err)
	}

	// Renew 10 days later: StartsAt must stay at original start, ExpiresAt extends to start+60d.
	now = start.AddDate(0, 0, 10)
	ord2, _ := paymentSvc.CreateOrder(ctx, "m1", product.ID, "ord-2-000002")
	if _, err := paymentSvc.SimulateMockPayment(ctx, "m1", ord2.ID, true, "sim-2-000002"); err != nil {
		t.Fatal(err)
	}
	cards, err := paymentSvc.ListMyCards(ctx, "m1")
	if err != nil || len(cards) != 1 {
		t.Fatalf("expected 1 card, got %#v (%v)", cards, err)
	}
	if !cards[0].StartsAt.Equal(start) {
		t.Fatalf("renewal overwrote StartsAt: want %v, got %v", start, cards[0].StartsAt)
	}
	if !cards[0].ExpiresAt.Equal(start.AddDate(0, 0, 60)) {
		t.Fatalf("unexpected extended ExpiresAt: want %v, got %v", start.AddDate(0, 0, 60), cards[0].ExpiresAt)
	}
}

func TestRefundDeductionAndOwedDays(t *testing.T) {
	ctx := context.Background()
	uow := memory.NewStore()
	start := time.Date(2026, 6, 1, 9, 0, 0, 0, time.UTC)
	now := start
	clock := func() time.Time { return now }

	bookingSvc := service.NewBookingService(uow)
	bookingSvc.Now = clock
	paymentSvc := service.NewPaymentService(uow, service.MockPaymentProvider{WebhookSecret: "secret"})
	paymentSvc.Now = clock

	store, _ := bookingSvc.CreateStore(ctx, "Central", "1 Main St", "")
	product, _ := paymentSvc.CreateProduct(ctx, store.ID, "30d", 19900, 30, "")

	ord1, _ := paymentSvc.CreateOrder(ctx, "m1", product.ID, "ord-ref-0001")
	_, _ = paymentSvc.SimulateMockPayment(ctx, "m1", ord1.ID, true, "sim-ref-0001")
	ord2, _ := paymentSvc.CreateOrder(ctx, "m1", product.ID, "ord-ref-0002")
	_, _ = paymentSvc.SimulateMockPayment(ctx, "m1", ord2.ID, true, "sim-ref-0002")

	// Day 5 (5 hours past day 4 -> ceil = 5 days):
	// 1st refund deducts 30d from 60d -> 25d remaining, card stays active, 0 owed days.
	now = start.Add(4*24*time.Hour + 5*time.Hour)
	ref1, err := paymentSvc.RefundOrder(ctx, ord2.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ref1.RefundOwedDays != 0 {
		t.Fatalf("expected 0 owed days on 1st refund, got %d", ref1.RefundOwedDays)
	}
	cards, _ := paymentSvc.ListMyCards(ctx, "m1")
	if cards[0].Status != domain.CardActive || !cards[0].ExpiresAt.Equal(start.AddDate(0, 0, 30)) || cards[0].OwedDays != 0 {
		t.Fatalf("expected active card expiring at +30d with 0 owed days, got %#v", cards[0])
	}

	// 2nd refund deducts 30d -> <= now: terminates card and records ceil(4d5h)=5 owed days.
	ref2, err := paymentSvc.RefundOrder(ctx, ord1.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ref2.RefundOwedDays != 5 {
		t.Fatalf("expected 5 owed days on 2nd refund, got %d", ref2.RefundOwedDays)
	}
	cards, _ = paymentSvc.ListMyCards(ctx, "m1")
	if cards[0].Status != domain.CardRefunded || cards[0].OwedDays != 5 || !cards[0].ExpiresAt.Equal(now) {
		t.Fatalf("expected refunded card with 5 owed days, got %#v", cards[0])
	}
}

func TestUpdateStoreAndCourseSyncFutureEntitiesOnly(t *testing.T) {
	ctx := context.Background()
	uow := memory.NewStore()
	now := time.Date(2026, 6, 1, 9, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }

	bookingSvc := service.NewBookingService(uow)
	bookingSvc.Now = clock
	paymentSvc := service.NewPaymentService(uow, service.MockPaymentProvider{WebhookSecret: "secret"})
	paymentSvc.Now = clock

	store, _ := bookingSvc.CreateStore(ctx, "Old Studio", "1 Rd", "")
	course, _ := bookingSvc.CreateCourse(ctx, "Old Yoga", "Desc", "Old Coach", "Bio", "")
	product, _ := paymentSvc.CreateProduct(ctx, store.ID, "30d", 19900, 30, "")

	ord, _ := paymentSvc.CreateOrder(ctx, "m1", product.ID, "ord-sync-001")
	_, _ = paymentSvc.SimulateMockPayment(ctx, "m1", ord.ID, true, "sim-sync-001")

	pastSession, _ := bookingSvc.CreateSession(ctx, course.ID, store.ID, now.Add(time.Hour), now.Add(2*time.Hour), 10, "")
	futureSession, _ := bookingSvc.CreateSession(ctx, course.ID, store.ID, now.Add(24*time.Hour), now.Add(25*time.Hour), 10, "")
	_, _ = bookingSvc.CreateBooking(ctx, "m1", pastSession.ID, "book-past-01")
	_, _ = bookingSvc.CreateBooking(ctx, "m1", futureSession.ID, "book-fut-001")

	// Move clock after pastSession has finished, before futureSession starts.
	now = now.Add(3 * time.Hour)

	if _, err := bookingSvc.UpdateStore(ctx, store.ID, "New Studio", "2 Ave"); err != nil {
		t.Fatal(err)
	}
	if _, err := bookingSvc.UpdateCourse(ctx, course.ID, "New Yoga", "Desc 2", "New Coach", "Bio 2"); err != nil {
		t.Fatal(err)
	}

	// Products and cards reflect new store name, while historical order keeps snapshot.
	products, _ := paymentSvc.ListProducts(ctx, store.ID, true)
	if products[0].StoreName != "New Studio" {
		t.Fatalf("expected product store name synced, got %q", products[0].StoreName)
	}
	cards, _ := paymentSvc.ListMyCards(ctx, "m1")
	if cards[0].StoreName != "New Studio" {
		t.Fatalf("expected card store name synced, got %q", cards[0].StoreName)
	}
	orders, _ := paymentSvc.ListMyOrders(ctx, "m1", domain.Page{Limit: 10})
	if orders[0].StoreName != "Old Studio" {
		t.Fatalf("expected historical order to keep snapshot 'Old Studio', got %q", orders[0].StoreName)
	}

	// Future session & booking reflect updated names; past session & booking keep historical snapshots.
	gotPastSession, _ := uow.Catalog().SessionByID(ctx, pastSession.ID)
	gotFutureSession, _ := uow.Catalog().SessionByID(ctx, futureSession.ID)
	if gotPastSession.StoreName != "Old Studio" || gotPastSession.CourseName != "Old Yoga" {
		t.Fatalf("past session mutated unexpectedly: %#v", gotPastSession)
	}
	if gotFutureSession.StoreName != "New Studio" || gotFutureSession.CourseName != "New Yoga" || gotFutureSession.CoachName != "New Coach" {
		t.Fatalf("future session not synced: %#v", gotFutureSession)
	}
	bookings, _ := bookingSvc.ListMyBookings(ctx, "m1", domain.Page{Limit: 10})
	for _, b := range bookings {
		if b.SessionID == pastSession.ID && (b.StoreName != "Old Studio" || b.CourseName != "Old Yoga") {
			t.Fatalf("past booking mutated unexpectedly: %#v", b)
		}
		if b.SessionID == futureSession.ID && (b.StoreName != "New Studio" || b.CourseName != "New Yoga" || b.CoachName != "New Coach") {
			t.Fatalf("future booking not synced: %#v", b)
		}
	}
}
