package domain

import (
	"context"
	"time"
)

type CatalogRepository interface {
	StoreByID(ctx context.Context, id string) (Store, error)
	StoreByIdempotency(ctx context.Context, key string) (Store, error)
	InsertStore(ctx context.Context, value Store) error
	UpdateStore(ctx context.Context, value Store) error
	ListStores(ctx context.Context, page Page) ([]Store, error)

	CourseByID(ctx context.Context, id string) (Course, error)
	CourseByIdempotency(ctx context.Context, key string) (Course, error)
	InsertCourse(ctx context.Context, value Course) error
	UpdateCourse(ctx context.Context, value Course) error
	ListCourses(ctx context.Context, page Page) ([]Course, error)

	SessionByID(ctx context.Context, id string) (ClassSession, error)
	SessionByIdempotency(ctx context.Context, key string) (ClassSession, error)
	InsertSession(ctx context.Context, value ClassSession) error
	UpdateSession(ctx context.Context, value ClassSession) error
	ListSessions(ctx context.Context, storeID string, from time.Time, page Page) ([]ClassSession, error)
	ReserveCapacity(ctx context.Context, sessionID string) error
	ReleaseCapacity(ctx context.Context, sessionID string) error
	SyncStoreNameInFutureSessions(ctx context.Context, storeID, storeName string, now time.Time) error
	SyncCourseInFutureSessions(ctx context.Context, courseID, courseName, coachName string, now time.Time) ([]string, error)
}

type BookingRepository interface {
	BookingByID(ctx context.Context, id string) (Booking, error)
	BookingByIdempotency(ctx context.Context, accountID, key string) (Booking, error)
	InsertBooking(ctx context.Context, value Booking) error
	UpdateBooking(ctx context.Context, value Booking) error
	ListBookingsByAccount(ctx context.Context, accountID string, page Page) ([]Booking, error)
	ListBookingsBySession(ctx context.Context, sessionID string) ([]Booking, error)
	ActiveBookingsByAccountStore(ctx context.Context, accountID, storeID string) ([]Booking, error)
	FindOverlappingBooking(ctx context.Context, accountID string, startsAt, endsAt time.Time) (Booking, error)
	SyncStoreNameInFutureBookings(ctx context.Context, storeID, storeName string, now time.Time) error
	SyncCourseInFutureBookings(ctx context.Context, sessionIDs []string, courseName, coachName string, now time.Time) error
}

type PaymentRepository interface {
	ProductByID(ctx context.Context, id string) (Product, error)
	ProductByIdempotency(ctx context.Context, key string) (Product, error)
	InsertProduct(ctx context.Context, value Product) error
	UpdateProduct(ctx context.Context, value Product) error
	ListProducts(ctx context.Context, storeID string) ([]Product, error)

	OrderByID(ctx context.Context, id string) (Order, error)
	OrderByIdempotency(ctx context.Context, accountID, key string) (Order, error)
	InsertOrder(ctx context.Context, value Order) error
	UpdateOrder(ctx context.Context, value Order) error
	SetOrderPaymentIntent(ctx context.Context, orderID, provider, reference string) (Order, error)
	ListOrdersByAccount(ctx context.Context, accountID string, page Page) ([]Order, error)
	ListOrders(ctx context.Context, storeID string, status OrderStatus, page Page) ([]Order, error)

	CardByAccountStore(ctx context.Context, accountID, storeID string) (Card, error)
	InsertCard(ctx context.Context, value Card) error
	UpdateCard(ctx context.Context, value Card) error
	ListCardsByAccount(ctx context.Context, accountID string) ([]Card, error)
	SyncStoreNameInProductsAndCards(ctx context.Context, storeID, storeName string) error
}

type AccessRepository interface {
	InsertPass(ctx context.Context, value Pass) error
	PassByID(ctx context.Context, id string) (Pass, error)
	UpdatePass(ctx context.Context, value Pass) error
	InsertAccessRecord(ctx context.Context, value AccessRecord) error
	ListAccessRecords(ctx context.Context, storeID string, page Page) ([]AccessRecord, error)
}

type Repositories interface {
	Catalog() CatalogRepository
	Bookings() BookingRepository
	Payments() PaymentRepository
	Access() AccessRepository
	// AcquireAccountLock serializes concurrent account-scoped writes (bookings,
	// payment webhooks, refunds) inside a transaction. Call EnsureAccountLock
	// before starting the transaction.
	AcquireAccountLock(ctx context.Context, accountID string) error
}

type UnitOfWork interface {
	Repositories
	// EnsureAccountLock idempotently creates the per-account lock document outside
	// a transaction so AcquireAccountLock inside a transaction only triggers
	// retryable WriteConflict (112) rather than DuplicateKey (11000).
	EnsureAccountLock(ctx context.Context, accountID string) error
	Transaction(ctx context.Context, fn func(ctx context.Context, repos Repositories) error) error
}
