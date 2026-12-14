package e2e

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	"app/infra/go-mongo/pkg/auth"
	"app/infra/go-mongo/pkg/server"
	"app/infra/go-mongo/pkg/storage"
	basestore "app/infra/go-mongo/pkg/store"
	accessv1 "app/services/lefit/gen/lefit/access/v1"
	"app/services/lefit/gen/lefit/access/v1/accessv1connect"
	bookingv1 "app/services/lefit/gen/lefit/booking/v1"
	"app/services/lefit/gen/lefit/booking/v1/bookingv1connect"
	paymentv1 "app/services/lefit/gen/lefit/payment/v1"
	"app/services/lefit/gen/lefit/payment/v1/paymentv1connect"
	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/repository/memory"
	mongorepo "app/services/lefit/internal/repository/mongo"
	"app/services/lefit/internal/service"
	connectapi "app/services/lefit/internal/transport/connect"
	httpapi "app/services/lefit/internal/transport/http"
	"connectrpc.com/connect"
	"golang.org/x/crypto/bcrypt"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type fixture struct {
	server     *httptest.Server
	now        time.Time
	auth       authv1connect.AuthServiceClient
	booking    bookingv1connect.BookingServiceClient
	payment    paymentv1connect.PaymentServiceClient
	access     accessv1connect.AccessServiceClient
	adminToken string
	accounts   basestore.Store
	paymentSvc *service.PaymentService
}

func openTestStores(t *testing.T) (basestore.Store, domain.UnitOfWork) {
	t.Helper()
	uri := strings.TrimSpace(os.Getenv("TEST_MONGO_URI"))
	if uri == "" {
		return basestore.NewMemory(), memory.NewStore()
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	dbName := fmt.Sprintf("test_lefit_%d", time.Now().UnixNano())
	db, closeClient, err := server.OpenMongoDatabase(ctx, uri, dbName)
	if err != nil {
		t.Fatalf("connect TEST_MONGO_URI: %v", err)
	}
	t.Cleanup(func() {
		dropCtx, dropCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer dropCancel()
		_ = db.Drop(dropCtx)
		closeClient()
	})
	baseMongo := basestore.NewMongo(db)
	if err := baseMongo.EnsureIndexes(ctx); err != nil {
		t.Fatalf("ensure base indexes: %v", err)
	}
	lefitMongo := mongorepo.NewStore(db)
	if err := lefitMongo.EnsureIndexes(ctx); err != nil {
		t.Fatalf("ensure lefit indexes: %v", err)
	}
	return baseMongo, lefitMongo
}

const testWebhookSecret = "test-mock-webhook-secret"

func newFixture(t *testing.T, provider service.PaymentProvider) *fixture {
	t.Helper()
	if provider == nil {
		provider = service.MockPaymentProvider{WebhookSecret: testWebhookSecret}
	}
	f := &fixture{now: time.Date(2026, 6, 1, 9, 0, 0, 0, time.UTC)}
	clock := func() time.Time { return f.now }
	accounts, uow := openTestStores(t)
	f.accounts = accounts
	objects, err := storage.NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte("operations-password"), bcrypt.MinCost)
	_ = accounts.InsertAccount(context.Background(), basestore.Account{
		ID:           "admin-1",
		DisplayName:  "Operations",
		Email:        "admin@example.test",
		PasswordHash: string(hash),
		Roles:        []string{domain.RoleAdmin},
		CreatedAt:    f.now,
	})

	authSvc := auth.NewService(accounts, auth.DevelopmentCodes{Code: "123456"}, auth.WithDefaultRoles(domain.RoleMember), auth.WithClock(clock))
	bookingSvc := service.NewBookingService(uow)
	bookingSvc.Now = clock
	paymentSvc := service.NewPaymentService(uow, provider)
	paymentSvc.Now = clock
	f.paymentSvc = paymentSvc
	accessSvc := service.NewAccessService(accounts, uow, []byte("test-signing-secret-at-least-32-bytes"))
	accessSvc.Now = clock

	handler := server.NewHandler(
		accounts,
		objects,
		nil,
		[]string{"*"},
		server.WithClock(clock),
		server.WithAuthService(authSvc),
		server.WithConnectRoutes(func(mux *http.ServeMux, opts ...connect.HandlerOption) {
			path, route := bookingv1connect.NewBookingServiceHandler(connectapi.NewBookingHandler(bookingSvc), opts...)
			mux.Handle(path, route)
			path, route = paymentv1connect.NewPaymentServiceHandler(connectapi.NewPaymentHandler(paymentSvc), opts...)
			mux.Handle(path, route)
			path, route = accessv1connect.NewAccessServiceHandler(connectapi.NewAccessHandler(accessSvc), opts...)
			mux.Handle(path, route)
		}),
		server.WithHTTPRoutes(func(mux *http.ServeMux) {
			httpapi.RegisterPaymentWebhooks(mux, paymentSvc)
		}),
	)
	f.server = httptest.NewServer(handler)
	t.Cleanup(f.server.Close)

	f.auth = authv1connect.NewAuthServiceClient(f.server.Client(), f.server.URL)
	f.booking = bookingv1connect.NewBookingServiceClient(f.server.Client(), f.server.URL)
	f.payment = paymentv1connect.NewPaymentServiceClient(f.server.Client(), f.server.URL)
	f.access = accessv1connect.NewAccessServiceClient(f.server.Client(), f.server.URL)

	res, err := f.auth.SignInWithPassword(context.Background(), connect.NewRequest(&authv1.SignInWithPasswordRequest{
		Email:    "admin@example.test",
		Password: "operations-password",
	}))
	if err != nil {
		t.Fatal(err)
	}
	f.adminToken = res.Msg.Session.Token
	return f
}

func authorized[T any](req *connect.Request[T], token string) *connect.Request[T] {
	req.Header().Set("authorization", "Bearer "+token)
	return req
}

func (f *fixture) memberToken(t *testing.T, phone string) string {
	t.Helper()
	res, err := f.auth.SignInWithPhone(context.Background(), connect.NewRequest(&authv1.SignInWithPhoneRequest{
		Phone: phone,
		Code:  "123456",
	}))
	if err != nil {
		t.Fatal(err)
	}
	return res.Msg.Session.Token
}

func (f *fixture) createCatalog(t *testing.T) (storeID, courseID, productID string) {
	t.Helper()
	ctx := context.Background()
	st, err := f.booking.CreateStore(ctx, authorized(connect.NewRequest(&bookingv1.CreateStoreRequest{
		Name: "Riverside Studio", Address: "100 River Rd",
	}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	c, err := f.booking.CreateCourse(ctx, authorized(connect.NewRequest(&bookingv1.CreateCourseRequest{
		Name: "Power Yoga", Description: "Strength & mobility", CoachName: "Lin", CoachBio: "8 years",
	}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	p, err := f.payment.CreateProduct(ctx, authorized(connect.NewRequest(&paymentv1.CreateProductRequest{
		StoreId: st.Msg.Store.Id, Name: "30-Day Pass", PriceCents: 19900, DurationDays: 30,
	}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	return st.Msg.Store.Id, c.Msg.Course.Id, p.Msg.Product.Id
}

func (f *fixture) createSession(t *testing.T, storeID, courseID string, start time.Time, capacity int32) string {
	t.Helper()
	res, err := f.booking.CreateSession(context.Background(), authorized(connect.NewRequest(&bookingv1.CreateSessionRequest{
		StoreId:  storeID,
		CourseId: courseID,
		StartsAt: timestamppb.New(start),
		EndsAt:   timestamppb.New(start.Add(time.Hour)),
		Capacity: capacity,
	}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	return res.Msg.Session.Id
}

func (f *fixture) purchaseViaWebhook(t *testing.T, token, productID, key string) string {
	t.Helper()
	ctx := context.Background()
	orderRes, err := f.payment.CreateOrder(ctx, authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{
		ProductId:      productID,
		IdempotencyKey: "order-" + key,
	}), token))
	if err != nil {
		t.Fatal(err)
	}
	initRes, err := f.payment.InitiatePayment(ctx, authorized(connect.NewRequest(&paymentv1.InitiatePaymentRequest{
		OrderId:        orderRes.Msg.Order.Id,
		IdempotencyKey: "init-" + key,
	}), token))
	if err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(map[string]string{
		"orderId":        orderRes.Msg.Order.Id,
		"reference":      initRes.Msg.PaymentReference,
		"idempotencyKey": "hook-" + key,
		"outcome":        "succeeded",
	})
	req, err := http.NewRequest(http.MethodPost, f.server.URL+"/webhooks/payment/mock", bytes.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("content-type", "application/json")
	req.Header.Set("X-Webhook-Secret", testWebhookSecret)
	resp, err := f.server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("webhook status %d", resp.StatusCode)
	}
	return orderRes.Msg.Order.Id
}

func TestFullBusinessLifecycle(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, nil)
	storeID, courseID, productID := f.createCatalog(t)
	s1 := f.createSession(t, storeID, courseID, f.now.Add(2*time.Hour), 2)
	sOverlap := f.createSession(t, storeID, courseID, f.now.Add(2*time.Hour+30*time.Minute), 2)
	sLater := f.createSession(t, storeID, courseID, f.now.AddDate(0, 0, 40), 2)
	sMid := f.createSession(t, storeID, courseID, f.now.AddDate(0, 0, 10), 2)
	member := f.memberToken(t, "13800138000")

	// Booking without membership fails
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: s1, IdempotencyKey: "book-no-card-01",
	}), member)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("expected failed precondition without card, got %v", err)
	}

	// Purchase via InitiatePayment + Webhook
	orderID := f.purchaseViaWebhook(t, member, productID, "first-0001")

	// Second purchase extends by 30 days (60 total)
	order2, err := f.payment.CreateOrder(ctx, authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{
		ProductId: productID, IdempotencyKey: "order-second-0002",
	}), member))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.payment.SimulateMockPayment(ctx, authorized(connect.NewRequest(&paymentv1.SimulateMockPaymentRequest{
		OrderId:        order2.Msg.Order.Id,
		Outcome:        paymentv1.PaymentOutcome_PAYMENT_OUTCOME_SUCCEEDED,
		IdempotencyKey: "sim-second-0002",
	}), member)); err != nil {
		t.Fatal(err)
	}
	cards, err := f.payment.ListMyCards(ctx, authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), member))
	if err != nil || len(cards.Msg.Cards) != 1 || !cards.Msg.Cards[0].ExpiresAt.AsTime().Equal(f.now.AddDate(0, 0, 60)) {
		t.Fatalf("expected 60-day extended card, got %#v (%v)", cards.Msg.Cards, err)
	}

	// Book classes across both 30-day windows and reject overlapping class
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: s1, IdempotencyKey: "book-s1-00001",
	}), member)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: sMid, IdempotencyKey: "book-smid-0001",
	}), member)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: sLater, IdempotencyKey: "book-slater-01",
	}), member)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: sOverlap, IdempotencyKey: "book-overlap-01",
	}), member)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("expected overlap rejection, got %v", err)
	}

	// Dynamic entry pass: allow once, then deny replay with typed enum
	passRes, err := f.access.CreatePass(ctx, authorized(connect.NewRequest(&accessv1.CreatePassRequest{StoreId: storeID}), member))
	if err != nil {
		t.Fatal(err)
	}
	verify1, err := f.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{
		Token: passRes.Msg.Pass.Token, StoreId: storeID, DeviceName: "Front Gate",
	}), f.adminToken))
	if err != nil || !verify1.Msg.Allowed {
		t.Fatalf("expected allowed entry, got %#v (%v)", verify1, err)
	}
	verify2, err := f.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{
		Token: passRes.Msg.Pass.Token, StoreId: storeID, DeviceName: "Front Gate",
	}), f.adminToken))
	if err != nil || verify2.Msg.Allowed || verify2.Msg.DenialReason != accessv1.AccessDenialReason_ACCESS_DENIAL_REASON_ALREADY_USED {
		t.Fatalf("expected ALREADY_USED denial, got %#v (%v)", verify2, err)
	}

	// Refund 1 of 2 orders deducts 30 days: card remains active (30d left), only sLater (>30d) is cancelled.
	f.now = f.now.AddDate(0, 0, 3)
	refund1, err := f.payment.RefundOrder(ctx, authorized(connect.NewRequest(&paymentv1.RefundOrderRequest{
		OrderId: order2.Msg.Order.Id, IdempotencyKey: "refund-00001",
	}), f.adminToken))
	if err != nil || refund1.Msg.Order.RefundOwedDays != 0 {
		t.Fatalf("expected 0 owed days when 30d remain after deduction, got %#v (%v)", refund1, err)
	}
	cardsAfter1, err := f.payment.ListMyCards(ctx, authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), member))
	if err != nil || len(cardsAfter1.Msg.Cards) != 1 || cardsAfter1.Msg.Cards[0].Status != paymentv1.CardStatus_CARD_STATUS_ACTIVE {
		t.Fatalf("expected active card after refunding 1 of 2 orders, got %#v (%v)", cardsAfter1, err)
	}

	// Refund the remaining active order after 3 days of usage: terminates card, records 3 owed days, cancels sMid.
	refund2, err := f.payment.RefundOrder(ctx, authorized(connect.NewRequest(&paymentv1.RefundOrderRequest{
		OrderId: orderID, IdempotencyKey: "refund-00002",
	}), f.adminToken))
	if err != nil || refund2.Msg.Order.RefundOwedDays != 3 {
		t.Fatalf("expected 3 owed days after refunding active order on day 3, got %#v (%v)", refund2, err)
	}
	cardsAfter2, err := f.payment.ListMyCards(ctx, authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), member))
	if err != nil || len(cardsAfter2.Msg.Cards) != 1 || cardsAfter2.Msg.Cards[0].Status != paymentv1.CardStatus_CARD_STATUS_REFUNDED || cardsAfter2.Msg.Cards[0].OwedDays != 3 {
		t.Fatalf("expected refunded card with 3 owed days, got %#v (%v)", cardsAfter2, err)
	}
	myBookings, err := f.booking.ListMyBookings(ctx, authorized(connect.NewRequest(&bookingv1.ListMyBookingsRequest{}), member))
	if err != nil || len(myBookings.Msg.Bookings) != 3 {
		t.Fatalf("expected 3 bookings, got %#v (%v)", myBookings, err)
	}
	bySession := map[string]*bookingv1.Booking{}
	for _, b := range myBookings.Msg.Bookings {
		bySession[b.SessionId] = b
	}
	if bySession[s1].Status != bookingv1.BookingStatus_BOOKING_STATUS_COMPLETED {
		t.Fatalf("expected past s1 booking to remain completed, got %v", bySession[s1].Status)
	}
	if bySession[sMid].CancellationReason != bookingv1.CancellationReason_CANCELLATION_REASON_MEMBERSHIP_REFUND {
		t.Fatalf("expected sMid cancelled by MEMBERSHIP_REFUND, got %v", bySession[sMid].CancellationReason)
	}
	if bySession[sLater].CancellationReason != bookingv1.CancellationReason_CANCELLATION_REASON_MEMBERSHIP_REFUND {
		t.Fatalf("expected sLater cancelled by MEMBERSHIP_REFUND, got %v", bySession[sLater].CancellationReason)
	}
}

func TestWebhookSecurityAndFailedAck(t *testing.T) {
	ctx := context.Background()
	// 1) Disabled when secret is empty
	fDisabled := newFixture(t, service.MockPaymentProvider{})
	payload, _ := json.Marshal(map[string]string{
		"orderId": "ord-1", "outcome": "succeeded",
	})
	resp, err := fDisabled.server.Client().Post(fDisabled.server.URL+"/webhooks/payment/mock", "application/json", bytes.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 when MOCK_WEBHOOK_SECRET is unset, got %d", resp.StatusCode)
	}

	// 2) Wrong secret is rejected; valid secret with outcome=failed returns 200 ACK while keeping order pending
	f := newFixture(t, nil)
	_, _, productID := f.createCatalog(t)
	member := f.memberToken(t, "13700137000")
	ord, err := f.payment.CreateOrder(ctx, authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{
		ProductId: productID, IdempotencyKey: "ord-fail-01",
	}), member))
	if err != nil {
		t.Fatal(err)
	}
	failPayload, _ := json.Marshal(map[string]string{
		"orderId": ord.Msg.Order.Id, "outcome": "failed",
	})
	badReq, _ := http.NewRequest(http.MethodPost, f.server.URL+"/webhooks/payment/mock", bytes.NewReader(failPayload))
	badReq.Header.Set("X-Webhook-Secret", "wrong-secret")
	badResp, err := f.server.Client().Do(badReq)
	if err != nil {
		t.Fatal(err)
	}
	_ = badResp.Body.Close()
	if badResp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for wrong secret, got %d", badResp.StatusCode)
	}

	okReq, _ := http.NewRequest(http.MethodPost, f.server.URL+"/webhooks/payment/mock", bytes.NewReader(failPayload))
	okReq.Header.Set("X-Webhook-Secret", testWebhookSecret)
	okResp, err := f.server.Client().Do(okReq)
	if err != nil {
		t.Fatal(err)
	}
	_ = okResp.Body.Close()
	if okResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 ACK for failed payment webhook, got %d", okResp.StatusCode)
	}
	orders, err := f.payment.ListMyOrders(ctx, authorized(connect.NewRequest(&paymentv1.ListMyOrdersRequest{}), member))
	if err != nil || len(orders.Msg.Orders) != 1 || orders.Msg.Orders[0].Status != paymentv1.OrderStatus_ORDER_STATUS_PENDING {
		t.Fatalf("expected pending order after failed webhook, got %#v (%v)", orders, err)
	}
}

func TestConcurrentRefundAndBookingSerialization(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, nil)
	storeID, courseID, productID := f.createCatalog(t)
	sessionID := f.createSession(t, storeID, courseID, f.now.Add(4*time.Hour), 10)
	member := f.memberToken(t, "13500135000")
	orderID := f.purchaseViaWebhook(t, member, productID, "race-refund-01")

	var wg sync.WaitGroup
	wg.Add(2)
	var refundErr, bookErr error
	go func() {
		defer wg.Done()
		_, refundErr = f.payment.RefundOrder(ctx, authorized(connect.NewRequest(&paymentv1.RefundOrderRequest{
			OrderId: orderID, IdempotencyKey: "race-ref-01",
		}), f.adminToken))
	}()
	go func() {
		defer wg.Done()
		_, bookErr = f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
			SessionId: sessionID, IdempotencyKey: "race-book-01",
		}), member))
	}()
	wg.Wait()
	if refundErr != nil {
		t.Fatalf("refund should succeed, got %v", refundErr)
	}
	// Regardless of execution order, after refund completes there must be NO active booked future booking!
	_ = bookErr
	bookings, err := f.booking.ListMyBookings(ctx, authorized(connect.NewRequest(&bookingv1.ListMyBookingsRequest{}), member))
	if err != nil {
		t.Fatal(err)
	}
	for _, b := range bookings.Msg.Bookings {
		if b.Status == bookingv1.BookingStatus_BOOKING_STATUS_BOOKED {
			t.Fatalf("write skew detected: refunded member still has active booking %#v", b)
		}
	}
}

func TestConcurrentCapacityAndOverlapAndIdempotency(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, nil)
	storeID, courseID, productID := f.createCatalog(t)
	sCap := f.createSession(t, storeID, courseID, f.now.Add(3*time.Hour), 1)
	sOverlapA := f.createSession(t, storeID, courseID, f.now.Add(6*time.Hour), 10)
	sOverlapB := f.createSession(t, storeID, courseID, f.now.Add(6*time.Hour+15*time.Minute), 10)

	// 1) Capacity 1 under 6 concurrent members
	const members = 6
	tokens := make([]string, members)
	for i := range members {
		tokens[i] = f.memberToken(t, fmt.Sprintf("136000000%02d", i))
		f.purchaseViaWebhook(t, tokens[i], productID, fmt.Sprintf("cap-%02d", i))
	}
	var wg sync.WaitGroup
	errs := make(chan error, members)
	for i, token := range tokens {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
				SessionId: sCap, IdempotencyKey: fmt.Sprintf("cap-book-%02d", i),
			}), token))
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	okCount, fullCount := 0, 0
	for err := range errs {
		if err == nil {
			okCount++
		} else if connect.CodeOf(err) == connect.CodeResourceExhausted {
			fullCount++
		} else {
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if okCount != 1 || fullCount != members-1 {
		t.Fatalf("expected 1 success and %d full, got %d/%d", members-1, okCount, fullCount)
	}

	// 2) Concurrent overlapping bookings for the same member: at most 1 succeeds
	overlapErrs := make(chan error, 2)
	for idx, sid := range []string{sOverlapA, sOverlapB} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
				SessionId: sid, IdempotencyKey: fmt.Sprintf("overlap-concurrent-%d", idx),
			}), tokens[0]))
			overlapErrs <- err
		}()
	}
	wg.Wait()
	close(overlapErrs)
	overlapSuccess, overlapRejected := 0, 0
	for err := range overlapErrs {
		if err == nil {
			overlapSuccess++
		} else if connect.CodeOf(err) == connect.CodeFailedPrecondition {
			overlapRejected++
		} else {
			t.Fatalf("unexpected overlap error: %v", err)
		}
	}
	if overlapSuccess != 1 || overlapRejected != 1 {
		t.Fatalf("expected 1 overlap success and 1 failed_precondition, got %d/%d", overlapSuccess, overlapRejected)
	}
}

func TestUnconfiguredWeChatProviderNeverFakesSuccess(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, service.UnconfiguredPaymentProvider{ProviderName: "wechat"})
	_, _, productID := f.createCatalog(t)
	member := f.memberToken(t, "13900139000")
	orderRes, err := f.payment.CreateOrder(ctx, authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{
		ProductId: productID, IdempotencyKey: "wechat-order-01",
	}), member))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.payment.InitiatePayment(ctx, authorized(connect.NewRequest(&paymentv1.InitiatePaymentRequest{
		OrderId: orderRes.Msg.Order.Id, IdempotencyKey: "wechat-init-01",
	}), member)); connect.CodeOf(err) != connect.CodeUnimplemented {
		t.Fatalf("expected CodeUnimplemented for unconfigured wechat provider, got %v", err)
	}
	if _, err := f.payment.SimulateMockPayment(ctx, authorized(connect.NewRequest(&paymentv1.SimulateMockPaymentRequest{
		OrderId: orderRes.Msg.Order.Id, Outcome: paymentv1.PaymentOutcome_PAYMENT_OUTCOME_SUCCEEDED, IdempotencyKey: "wechat-sim-01",
	}), member)); connect.CodeOf(err) != connect.CodeUnimplemented {
		t.Fatalf("expected CodeUnimplemented when simulating non-mock provider, got %v", err)
	}
}
