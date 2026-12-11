package lefit

import (
	"errors"
	"time"
)

var (
	ErrNotFound = errors.New("lefit record not found")
	ErrConflict = errors.New("lefit record conflict")
	ErrCapacity = errors.New("class session is full")
)

type Store struct {
	ID        string    `bson:"_id"`
	Name      string    `bson:"name"`
	Address   string    `bson:"address"`
	CreatedAt time.Time `bson:"createdAt"`
}

type Course struct {
	ID          string `bson:"_id"`
	Name        string `bson:"name"`
	Description string `bson:"description"`
	CoachName   string `bson:"coachName"`
	CoachBio    string `bson:"coachBio"`
}

type ClassSession struct {
	ID          string     `bson:"_id"`
	CourseID    string     `bson:"courseId"`
	StoreID     string     `bson:"storeId"`
	CourseName  string     `bson:"courseName"`
	StoreName   string     `bson:"storeName"`
	CoachName   string     `bson:"coachName"`
	StartsAt    time.Time  `bson:"startsAt"`
	EndsAt      time.Time  `bson:"endsAt"`
	Capacity    int        `bson:"capacity"`
	BookedCount int        `bson:"bookedCount"`
	CancelledAt *time.Time `bson:"cancelledAt,omitempty"`
}

type BookingStatus string

const (
	BookingBooked    BookingStatus = "booked"
	BookingCancelled BookingStatus = "cancelled"
	BookingCompleted BookingStatus = "completed"
)

type Booking struct {
	ID                 string        `bson:"_id"`
	SessionID          string        `bson:"sessionId"`
	AccountID          string        `bson:"accountId"`
	StoreID            string        `bson:"storeId"`
	CourseName         string        `bson:"courseName"`
	StoreName          string        `bson:"storeName"`
	CoachName          string        `bson:"coachName"`
	StartsAt           time.Time     `bson:"startsAt"`
	EndsAt             time.Time     `bson:"endsAt"`
	Status             BookingStatus `bson:"status"`
	CancellationReason string        `bson:"cancellationReason,omitempty"`
	IdempotencyKey     string        `bson:"idempotencyKey"`
	CreatedAt          time.Time     `bson:"createdAt"`
	CancelledAt        *time.Time    `bson:"cancelledAt,omitempty"`
}

type Product struct {
	ID           string `bson:"_id"`
	StoreID      string `bson:"storeId"`
	StoreName    string `bson:"storeName"`
	Name         string `bson:"name"`
	PriceCents   int64  `bson:"priceCents"`
	DurationDays int    `bson:"durationDays"`
	Active       bool   `bson:"active"`
}

type OrderStatus string

const (
	OrderPending   OrderStatus = "pending"
	OrderPaid      OrderStatus = "paid"
	OrderRefunded  OrderStatus = "refunded"
	OrderCancelled OrderStatus = "cancelled"
)

type Order struct {
	ID               string      `bson:"_id"`
	AccountID        string      `bson:"accountId"`
	ProductID        string      `bson:"productId"`
	ProductName      string      `bson:"productName"`
	StoreID          string      `bson:"storeId"`
	StoreName        string      `bson:"storeName"`
	PriceCents       int64       `bson:"priceCents"`
	DurationDays     int         `bson:"durationDays"`
	Status           OrderStatus `bson:"status"`
	PaymentProvider  string      `bson:"paymentProvider,omitempty"`
	PaymentReference string      `bson:"paymentReference,omitempty"`
	IdempotencyKey   string      `bson:"idempotencyKey"`
	CreatedAt        time.Time   `bson:"createdAt"`
	PaidAt           *time.Time  `bson:"paidAt,omitempty"`
	RefundedAt       *time.Time  `bson:"refundedAt,omitempty"`
}

type CardStatus string

const (
	CardActive   CardStatus = "active"
	CardExpired  CardStatus = "expired"
	CardRefunded CardStatus = "refunded"
)

type Card struct {
	ID        string     `bson:"_id"`
	AccountID string     `bson:"accountId"`
	StoreID   string     `bson:"storeId"`
	StoreName string     `bson:"storeName"`
	StartsAt  time.Time  `bson:"startsAt"`
	ExpiresAt time.Time  `bson:"expiresAt"`
	Status    CardStatus `bson:"status"`
	UpdatedAt time.Time  `bson:"updatedAt"`
}

type Pass struct {
	ID        string     `bson:"_id"`
	AccountID string     `bson:"accountId"`
	StoreID   string     `bson:"storeId"`
	TokenHash string     `bson:"tokenHash"`
	ExpiresAt time.Time  `bson:"expiresAt"`
	UsedAt    *time.Time `bson:"usedAt,omitempty"`
}

type AccessRecord struct {
	ID          string    `bson:"_id"`
	AccountID   string    `bson:"accountId,omitempty"`
	AccountName string    `bson:"accountName,omitempty"`
	StoreID     string    `bson:"storeId,omitempty"`
	StoreName   string    `bson:"storeName,omitempty"`
	DeviceName  string    `bson:"deviceName"`
	Allowed     bool      `bson:"allowed"`
	Reason      string    `bson:"reason"`
	VerifiedAt  time.Time `bson:"verifiedAt"`
}

type Page struct{ Offset, Limit int }
