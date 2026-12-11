package lefit

import (
	"context"
	"time"
)

type Repository interface {
	StoreByID(string) (Store, error)
	InsertStore(Store) error
	UpdateStore(Store) error
	ListStores(Page) ([]Store, error)
	CourseByID(string) (Course, error)
	InsertCourse(Course) error
	UpdateCourse(Course) error
	ListCourses(Page) ([]Course, error)
	SessionByID(string) (ClassSession, error)
	InsertSession(ClassSession) error
	UpdateSession(ClassSession) error
	ListSessions(string, time.Time, Page) ([]ClassSession, error)
	ReserveCapacity(string) error
	ReleaseCapacity(string) error
	BookingByID(string) (Booking, error)
	BookingByIdempotency(string, string) (Booking, error)
	InsertBooking(Booking) error
	UpdateBooking(Booking) error
	ListBookingsByAccount(string, Page) ([]Booking, error)
	ListBookingsBySession(string) ([]Booking, error)
	ActiveBookingsByAccountStore(string, string) ([]Booking, error)
	ProductByID(string) (Product, error)
	InsertProduct(Product) error
	UpdateProduct(Product) error
	ListProducts(string) ([]Product, error)
	OrderByID(string) (Order, error)
	OrderByIdempotency(string, string) (Order, error)
	InsertOrder(Order) error
	UpdateOrder(Order) error
	ListOrdersByAccount(string) ([]Order, error)
	ListOrders(string, OrderStatus) ([]Order, error)
	CardByAccountStore(string, string) (Card, error)
	InsertCard(Card) error
	UpdateCard(Card) error
	ListCardsByAccount(string) ([]Card, error)
	InsertPass(Pass) error
	PassByID(string) (Pass, error)
	UpdatePass(Pass) error
	InsertAccessRecord(AccessRecord) error
	ListAccessRecords(string, Page) ([]AccessRecord, error)
}

type Database interface {
	View(context.Context, func(Repository) error) error
	Transaction(context.Context, func(Repository) error) error
}
