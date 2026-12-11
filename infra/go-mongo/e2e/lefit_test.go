package e2e

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	authv1 "app/infra/go-mongo/gen/base/auth/v1"
	"app/infra/go-mongo/gen/base/auth/v1/authv1connect"
	accessv1 "app/infra/go-mongo/gen/lefit/access/v1"
	"app/infra/go-mongo/gen/lefit/access/v1/accessv1connect"
	bookingv1 "app/infra/go-mongo/gen/lefit/booking/v1"
	"app/infra/go-mongo/gen/lefit/booking/v1/bookingv1connect"
	paymentv1 "app/infra/go-mongo/gen/lefit/payment/v1"
	"app/infra/go-mongo/gen/lefit/payment/v1/paymentv1connect"
	"app/infra/go-mongo/internal/app"
	"app/infra/go-mongo/internal/lefit"
	"app/infra/go-mongo/internal/lefitapi"
	"app/infra/go-mongo/internal/service"
	"app/infra/go-mongo/internal/storage"
	"app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"golang.org/x/crypto/bcrypt"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type businessFixture struct {
	server     *httptest.Server
	auth       authv1connect.AuthServiceClient
	booking    bookingv1connect.BookingServiceClient
	payment    paymentv1connect.PaymentServiceClient
	access     accessv1connect.AccessServiceClient
	adminToken string
	now        *time.Time
}

func newBusinessFixture(t *testing.T) *businessFixture {
	t.Helper()
	ctx := context.Background()
	now := time.Date(2026, 12, 11, 8, 0, 0, 0, time.UTC)
	accounts := store.NewMemory()
	data := lefit.NewMemoryStore()
	hash, err := bcrypt.GenerateFromPassword([]byte("operations-password"), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	if err := accounts.InsertAccount(ctx, store.Account{ID: "dual-role-admin", DisplayName: "Operations Admin", Email: "admin@example.test", Phone: "13900139000", PasswordHash: string(hash), Roles: []string{lefitapi.RoleAdmin, lefitapi.RoleMember}, CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	objects, err := storage.NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	auth := service.NewAuth(accounts, service.DevelopmentCodes{Code: "123456"}, service.WithDefaultRoles(lefitapi.RoleMember))
	auth.Now = func() time.Time { return now }
	booking := lefitapi.NewBooking(accounts, data)
	booking.Now = func() time.Time { return now }
	payment := lefitapi.NewPayment(accounts, data, lefitapi.MockPayment{})
	payment.Now = func() time.Time { return now }
	access := lefitapi.NewAccess(accounts, data, []byte("test-signing-secret-with-32-characters"))
	access.Now = func() time.Time { return now }
	server := httptest.NewServer(app.NewHandler(accounts, objects, service.DevelopmentCodes{Code: "123456"}, []string{"*"},
		app.WithAuth(auth),
		app.WithRoutes(func(mux *http.ServeMux) {
			path, handler := bookingv1connect.NewBookingServiceHandler(booking)
			mux.Handle(path, handler)
			path, handler = paymentv1connect.NewPaymentServiceHandler(payment)
			mux.Handle(path, handler)
			path, handler = accessv1connect.NewAccessServiceHandler(access)
			mux.Handle(path, handler)
		}),
	))
	t.Cleanup(server.Close)
	fixture := &businessFixture{server: server, auth: authv1connect.NewAuthServiceClient(server.Client(), server.URL), booking: bookingv1connect.NewBookingServiceClient(server.Client(), server.URL), payment: paymentv1connect.NewPaymentServiceClient(server.Client(), server.URL), access: accessv1connect.NewAccessServiceClient(server.Client(), server.URL), now: &now}
	admin, err := fixture.auth.SignInWithPassword(ctx, connect.NewRequest(&authv1.SignInWithPasswordRequest{Email: "admin@example.test", Password: "operations-password"}))
	if err != nil {
		t.Fatal(err)
	}
	if len(admin.Msg.Account.Roles) != 2 {
		t.Fatal("one account should hold both fixed roles")
	}
	fixture.adminToken = admin.Msg.Token
	return fixture
}

func (f *businessFixture) memberToken(t *testing.T, phone string) string {
	t.Helper()
	response, err := f.auth.SignInWithPhone(context.Background(), connect.NewRequest(&authv1.SignInWithPhoneRequest{Phone: phone, Code: "123456"}))
	if err != nil {
		t.Fatal(err)
	}
	if len(response.Msg.Account.Roles) != 1 || response.Msg.Account.Roles[0] != lefitapi.RoleMember {
		t.Fatalf("phone account roles: %v", response.Msg.Account.Roles)
	}
	return response.Msg.Token
}

func authorized[T any](request *connect.Request[T], token string) *connect.Request[T] {
	request.Header().Set("authorization", "Bearer "+token)
	return request
}

func (f *businessFixture) createCatalog(t *testing.T, capacity int32) (string, string) {
	t.Helper()
	ctx := context.Background()
	store, err := f.booking.CreateStore(ctx, authorized(connect.NewRequest(&bookingv1.CreateStoreRequest{Name: "River North Studio", Address: "18 Riverside Road"}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.booking.CreateCourse(ctx, authorized(connect.NewRequest(&bookingv1.CreateCourseRequest{Name: "Power Yoga", Description: "Strength and mobility", CoachName: "Alex Chen", CoachBio: "Certified yoga coach"}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	product, err := f.payment.CreateProduct(ctx, authorized(connect.NewRequest(&paymentv1.CreateProductRequest{StoreId: store.Msg.Id, Name: "30-Day Studio Pass", PriceCents: 19900, DurationDays: 30}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	return store.Msg.Id, product.Msg.Id
}

func (f *businessFixture) createSession(t *testing.T, storeID string, startsAt time.Time, capacity int32) string {
	t.Helper()
	courses, err := f.booking.ListCourses(context.Background(), authorized(connect.NewRequest(&bookingv1.ListCoursesRequest{}), f.adminToken))
	if err != nil || len(courses.Msg.Courses) == 0 {
		t.Fatalf("list courses: %v", err)
	}
	session, err := f.booking.CreateSession(context.Background(), authorized(connect.NewRequest(&bookingv1.CreateSessionRequest{CourseId: courses.Msg.Courses[0].Id, StoreId: storeID, StartsAt: timestamppb.New(startsAt), EndsAt: timestamppb.New(startsAt.Add(time.Hour)), Capacity: capacity}), f.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	return session.Msg.Id
}

func (f *businessFixture) purchase(t *testing.T, token, productID, suffix string) (string, error) {
	t.Helper()
	ctx := context.Background()
	order, err := f.payment.CreateOrder(ctx, authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{ProductId: productID, IdempotencyKey: "create-order-" + suffix}), token))
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.payment.PayOrder(ctx, authorized(connect.NewRequest(&paymentv1.PayOrderRequest{OrderId: order.Msg.Id, MockOutcome: "success", IdempotencyKey: "pay-order-" + suffix}), token))
	return order.Msg.Id, err
}

func TestLeFitMemberAndOperationsJourney(t *testing.T) {
	ctx := context.Background()
	fixture := newBusinessFixture(t)
	memberToken := fixture.memberToken(t, "13800138000")
	storeID, productID := fixture.createCatalog(t, 1)
	startsAt := fixture.now.Add(2 * time.Hour)
	sessionID := fixture.createSession(t, storeID, startsAt, 1)

	if _, err := fixture.booking.CreateStore(ctx, authorized(connect.NewRequest(&bookingv1.CreateStoreRequest{Name: "Forbidden", Address: "Nowhere"}), memberToken)); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("member admin operation returned %v", err)
	}
	if _, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "before-card-0001"}), memberToken)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("booking without membership returned %v", err)
	}

	orderRequest := &paymentv1.CreateOrderRequest{ProductId: productID, IdempotencyKey: "member-order-0001"}
	order, err := fixture.payment.CreateOrder(ctx, authorized(connect.NewRequest(orderRequest), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	repeatedOrder, err := fixture.payment.CreateOrder(ctx, authorized(connect.NewRequest(orderRequest), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	if order.Msg.Id != repeatedOrder.Msg.Id || order.Msg.StoreName != "River North Studio" || order.Msg.PriceCents != 19900 {
		t.Fatal("order idempotency or snapshot failed")
	}
	if _, err := fixture.payment.PayOrder(ctx, authorized(connect.NewRequest(&paymentv1.PayOrderRequest{OrderId: order.Msg.Id, MockOutcome: "failed", IdempotencyKey: "payment-attempt-01"}), memberToken)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("mock failure returned %v", err)
	}
	paid, err := fixture.payment.PayOrder(ctx, authorized(connect.NewRequest(&paymentv1.PayOrderRequest{OrderId: order.Msg.Id, MockOutcome: "success", IdempotencyKey: "payment-attempt-02"}), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	if paid.Msg.Status != paymentv1.OrderStatus_ORDER_STATUS_PAID || paid.Msg.PaymentProvider != "mock" {
		t.Fatal("order was not paid by mock provider")
	}

	cards, err := fixture.payment.ListMyCards(ctx, authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	if len(cards.Msg.Cards) != 1 || !cards.Msg.Cards[0].ExpiresAt.AsTime().Equal(fixture.now.AddDate(0, 0, 30)) {
		t.Fatalf("unexpected initial card: %#v", cards.Msg.Cards)
	}
	secondOrderID, err := fixture.purchase(t, memberToken, productID, "extension-0001")
	if err != nil {
		t.Fatal(err)
	}
	cards, _ = fixture.payment.ListMyCards(ctx, authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), memberToken))
	if !cards.Msg.Cards[0].ExpiresAt.AsTime().Equal(fixture.now.AddDate(0, 0, 60)) {
		t.Fatalf("membership did not extend by 30 days: %s", cards.Msg.Cards[0].ExpiresAt.AsTime())
	}

	bookingRequest := &bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "booking-member-0001"}
	booking, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(bookingRequest), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	repeatedBooking, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(bookingRequest), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	if booking.Msg.Id != repeatedBooking.Msg.Id {
		t.Fatal("booking idempotency failed")
	}
	if _, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "booking-member-0002"}), memberToken)); connect.CodeOf(err) != connect.CodeAlreadyExists {
		t.Fatalf("duplicate booking returned %v", err)
	}
	overlapID := fixture.createSession(t, storeID, startsAt.Add(30*time.Minute), 5)
	if _, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: overlapID, IdempotencyKey: "booking-overlap-001"}), memberToken)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("overlapping booking returned %v", err)
	}

	otherMember := fixture.memberToken(t, "13700137000")
	if _, err := fixture.purchase(t, otherMember, productID, "other-member-001"); err != nil {
		t.Fatal(err)
	}
	if _, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "other-full-booking-1"}), otherMember)); connect.CodeOf(err) != connect.CodeResourceExhausted {
		t.Fatalf("full session returned %v", err)
	}

	pass, err := fixture.access.CreatePass(ctx, authorized(connect.NewRequest(&accessv1.CreatePassRequest{StoreId: storeID}), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	unusedPass, err := fixture.access.CreatePass(ctx, authorized(connect.NewRequest(&accessv1.CreatePassRequest{StoreId: storeID}), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	verified, err := fixture.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{Token: pass.Msg.Token, StoreId: storeID, DeviceName: "Front desk simulator"}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if !verified.Msg.Allowed {
		t.Fatalf("valid pass rejected: %s", verified.Msg.Reason)
	}
	replay, err := fixture.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{Token: pass.Msg.Token, StoreId: storeID, DeviceName: "Front desk simulator"}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if replay.Msg.Allowed || replay.Msg.Reason != "already_used" {
		t.Fatalf("replay returned %#v", replay.Msg)
	}

	refunded, err := fixture.payment.RefundOrder(ctx, authorized(connect.NewRequest(&paymentv1.RefundOrderRequest{OrderId: secondOrderID}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if refunded.Msg.Status != paymentv1.OrderStatus_ORDER_STATUS_REFUNDED {
		t.Fatal("full refund failed")
	}
	bookings, err := fixture.booking.ListMyBookings(ctx, authorized(connect.NewRequest(&bookingv1.ListMyBookingsRequest{}), memberToken))
	if err != nil {
		t.Fatal(err)
	}
	if len(bookings.Msg.Bookings) != 1 || bookings.Msg.Bookings[0].Status != bookingv1.BookingStatus_BOOKING_STATUS_CANCELLED || bookings.Msg.Bookings[0].CancellationReason != "membership_refund" {
		t.Fatalf("refund did not preserve cancelled booking history: %#v", bookings.Msg.Bookings)
	}
	afterRefund, err := fixture.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{Token: unusedPass.Msg.Token, StoreId: storeID, DeviceName: "Front desk simulator"}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if afterRefund.Msg.Allowed || afterRefund.Msg.Reason != "no_valid_membership" {
		t.Fatalf("refunded membership pass returned %#v", afterRefund.Msg)
	}
	if _, err := fixture.access.CreatePass(ctx, authorized(connect.NewRequest(&accessv1.CreatePassRequest{StoreId: storeID}), memberToken)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("refunded card created pass: %v", err)
	}
	invalid, err := fixture.access.VerifyPass(ctx, authorized(connect.NewRequest(&accessv1.VerifyPassRequest{Token: "forged.token", StoreId: storeID, DeviceName: "Front desk simulator"}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if invalid.Msg.Allowed {
		t.Fatal("forged token was accepted")
	}
	records, err := fixture.access.ListRecords(ctx, authorized(connect.NewRequest(&accessv1.ListRecordsRequest{StoreId: storeID}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if len(records.Msg.Records) != 4 {
		t.Fatalf("expected immutable success/failure history, got %d", len(records.Msg.Records))
	}

	otherBooking, err := fixture.booking.CreateBooking(ctx, authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "other-after-refund-01"}), otherMember))
	if err != nil {
		t.Fatal(err)
	}
	*fixture.now = startsAt.Add(10 * time.Minute)
	if _, err := fixture.booking.CancelBooking(ctx, authorized(connect.NewRequest(&bookingv1.CancelBookingRequest{BookingId: otherBooking.Msg.Id}), otherMember)); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("late cancellation returned %v", err)
	}
	cancelledSession, err := fixture.booking.CancelSession(ctx, authorized(connect.NewRequest(&bookingv1.CancelSessionRequest{Id: sessionID}), fixture.adminToken))
	if err != nil {
		t.Fatal(err)
	}
	if cancelledSession.Msg.CancelledAt == nil {
		t.Fatal("session cancellation timestamp missing")
	}
	otherBookings, _ := fixture.booking.ListMyBookings(ctx, authorized(connect.NewRequest(&bookingv1.ListMyBookingsRequest{}), otherMember))
	if otherBookings.Msg.Bookings[0].CancellationReason != "class_cancelled" {
		t.Fatal("admin session cancellation did not cancel booking")
	}
}

func TestConcurrentBookingsNeverExceedCapacity(t *testing.T) {
	fixture := newBusinessFixture(t)
	storeID, productID := fixture.createCatalog(t, 1)
	sessionID := fixture.createSession(t, storeID, fixture.now.Add(3*time.Hour), 1)
	const members = 6
	tokens := make([]string, members)
	for index := range tokens {
		tokens[index] = fixture.memberToken(t, fmt.Sprintf("136000000%02d", index))
		if _, err := fixture.purchase(t, tokens[index], productID, fmt.Sprintf("concurrent-%02d", index)); err != nil {
			t.Fatal(err)
		}
	}
	var wait sync.WaitGroup
	results := make(chan error, members)
	for index, token := range tokens {
		wait.Add(1)
		go func() {
			defer wait.Done()
			_, err := fixture.booking.CreateBooking(context.Background(), authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: fmt.Sprintf("concurrent-booking-%02d", index)}), token))
			results <- err
		}()
	}
	wait.Wait()
	close(results)
	succeeded, full := 0, 0
	for err := range results {
		if err == nil {
			succeeded++
		} else if connect.CodeOf(err) == connect.CodeResourceExhausted {
			full++
		} else {
			t.Errorf("unexpected concurrent result: %v", err)
		}
	}
	if succeeded != 1 || full != members-1 {
		t.Fatalf("capacity one produced %d successes and %d full responses", succeeded, full)
	}
}
