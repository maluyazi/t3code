package e2e

import (
	"context"
	"sync"
	"testing"
	"time"

	bookingv1 "app/infra/go-mongo/gen/lefit/booking/v1"
	paymentv1 "app/infra/go-mongo/gen/lefit/payment/v1"
	"connectrpc.com/connect"
)

func TestConcurrentWritesAreIdempotent(t *testing.T) {
	fixture := newBusinessFixture(t)
	storeID, productID := fixture.createCatalog(t, 1)
	sessionID := fixture.createSession(t, storeID, fixture.now.Add(4*time.Hour), 10)
	member := fixture.memberToken(t, "13500135000")
	const attempts = 6

	orderIDs := make(chan string, attempts)
	orderErrors := make(chan error, attempts)
	var wait sync.WaitGroup
	for range attempts {
		wait.Add(1)
		go func() {
			defer wait.Done()
			response, err := fixture.payment.CreateOrder(context.Background(), authorized(connect.NewRequest(&paymentv1.CreateOrderRequest{ProductId: productID, IdempotencyKey: "shared-order-key-0001"}), member))
			if err == nil {
				orderIDs <- response.Msg.Id
			}
			orderErrors <- err
		}()
	}
	wait.Wait()
	close(orderIDs)
	close(orderErrors)
	for err := range orderErrors {
		if err != nil {
			t.Fatalf("idempotent create order: %v", err)
		}
	}
	var orderID string
	for id := range orderIDs {
		if orderID == "" {
			orderID = id
		}
		if id != orderID {
			t.Fatalf("created multiple orders: %s and %s", orderID, id)
		}
	}

	paymentErrors := make(chan error, attempts)
	for range attempts {
		wait.Add(1)
		go func() {
			defer wait.Done()
			_, err := fixture.payment.PayOrder(context.Background(), authorized(connect.NewRequest(&paymentv1.PayOrderRequest{OrderId: orderID, MockOutcome: "success", IdempotencyKey: "shared-payment-key-01"}), member))
			paymentErrors <- err
		}()
	}
	wait.Wait()
	close(paymentErrors)
	for err := range paymentErrors {
		if err != nil {
			t.Fatalf("idempotent payment: %v", err)
		}
	}
	cards, err := fixture.payment.ListMyCards(context.Background(), authorized(connect.NewRequest(&paymentv1.ListMyCardsRequest{}), member))
	if err != nil || len(cards.Msg.Cards) != 1 || !cards.Msg.Cards[0].ExpiresAt.AsTime().Equal(fixture.now.AddDate(0, 0, 30)) {
		t.Fatalf("concurrent payment extended the card more than once: %#v", cards.Msg.Cards)
	}

	bookingIDs := make(chan string, attempts)
	bookingErrors := make(chan error, attempts)
	for range attempts {
		wait.Add(1)
		go func() {
			defer wait.Done()
			response, err := fixture.booking.CreateBooking(context.Background(), authorized(connect.NewRequest(&bookingv1.CreateBookingRequest{SessionId: sessionID, IdempotencyKey: "shared-booking-key-01"}), member))
			if err == nil {
				bookingIDs <- response.Msg.Id
			}
			bookingErrors <- err
		}()
	}
	wait.Wait()
	close(bookingIDs)
	close(bookingErrors)
	for err := range bookingErrors {
		if err != nil {
			t.Fatalf("idempotent booking: %v", err)
		}
	}
	var bookingID string
	for id := range bookingIDs {
		if bookingID == "" {
			bookingID = id
		}
		if id != bookingID {
			t.Fatalf("created multiple bookings: %s and %s", bookingID, id)
		}
	}
}
