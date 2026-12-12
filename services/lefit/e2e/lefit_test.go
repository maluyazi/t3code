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

func newFixture(t *testing.T, provider service.PaymentProvider) *fixture {
	t.Helper()
	if provider == nil {
		provider = service.MockPaymentProvider{}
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
		auth.DevelopmentCodes{Code: "123456"},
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
	resp, err := f.server.Client().Post(f.server.URL+"/webhooks/payment/mock", "application/json", bytes.NewReader(payload))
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

	// Book class and reject overlapping class
	if _, err := f.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{
		SessionId: s1, IdempotencyKey: "book-s1-00001",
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

	// Refund cancels future bookings with typed reason MEMBERSHIP_REFUND
	if _, err := f.payment.RefundOrder(ctx, authorized(connect.NewRequest(&paymentv1.RefundOrderRequest{
		OrderId: orderID, IdempotencyKey: "refund-00001",
	}), f.adminToken)); err != nil {
		t.Fatal(err)
	}
	myBookings, err := f.booking.ListMyBookings(ctx, authorized(connect.NewRequest(&bookingv1.ListMyBookingsRequest{}), member))
	if err != nil || len(myBookings.Msg.Bookings) != 1 || myBookings.Msg.Bookings[0].CancellationReason != bookingv1.CancellationReason_CANCELLATION_REASON_MEMBERSHIP_REFUND {
		t.Fatalf("expected MEMBERSHIP_REFUND cancellation, got %#v (%v)", myBookings.Msg.Bookings, err)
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
