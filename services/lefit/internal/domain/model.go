package domain

import (
	"errors"
	"time"
)

const (
	RoleMember = "member"
	RoleAdmin  = "operations_admin"
)

var (
	ErrNotFound = errors.New("record not found")
	ErrConflict = errors.New("record already exists")
	ErrCapacity = errors.New("class session is full")
)

type ErrorKind string

const (
	ErrInvalidArgument    ErrorKind = "invalid_argument"
	ErrFailedPrecondition ErrorKind = "failed_precondition"
	ErrAlreadyExists      ErrorKind = "already_exists"
	ErrNotFoundKind       ErrorKind = "not_found"
	ErrResourceExhausted  ErrorKind = "resource_exhausted"
	ErrUnimplemented      ErrorKind = "unimplemented"
	ErrPermissionDenied   ErrorKind = "permission_denied"
)

type DomainError struct {
	Kind    ErrorKind
	Message string
}

func (e *DomainError) Error() string { return e.Message }

func InvalidArgument(msg string) error {
	return &DomainError{Kind: ErrInvalidArgument, Message: msg}
}
func FailedPrecondition(msg string) error {
	return &DomainError{Kind: ErrFailedPrecondition, Message: msg}
}
func AlreadyExists(msg string) error {
	return &DomainError{Kind: ErrAlreadyExists, Message: msg}
}
func NotFound(msg string) error {
	return &DomainError{Kind: ErrNotFoundKind, Message: msg}
}
func Unimplemented(msg string) error {
	return &DomainError{Kind: ErrUnimplemented, Message: msg}
}
func PermissionDenied(msg string) error {
	return &DomainError{Kind: ErrPermissionDenied, Message: msg}
}

type Page struct {
	Offset int
	Limit  int
}

type Store struct {
	ID             string    `bson:"_id"`
	Name           string    `bson:"name"`
	Address        string    `bson:"address"`
	IdempotencyKey string    `bson:"idempotencyKey,omitempty"`
	CreatedAt      time.Time `bson:"createdAt"`
}

type Course struct {
	ID             string `bson:"_id"`
	Name           string `bson:"name"`
	Description    string `bson:"description"`
	CoachName      string `bson:"coachName"`
	CoachBio       string `bson:"coachBio"`
	IdempotencyKey string `bson:"idempotencyKey,omitempty"`
}

type ClassSession struct {
	ID             string     `bson:"_id"`
	CourseID       string     `bson:"courseId"`
	StoreID        string     `bson:"storeId"`
	CourseName     string     `bson:"courseName"`
	StoreName      string     `bson:"storeName"`
	CoachName      string     `bson:"coachName"`
	StartsAt       time.Time  `bson:"startsAt"`
	EndsAt         time.Time  `bson:"endsAt"`
	Capacity       int        `bson:"capacity"`
	BookedCount    int        `bson:"bookedCount"`
	IdempotencyKey string     `bson:"idempotencyKey,omitempty"`
	CancelledAt    *time.Time `bson:"cancelledAt,omitempty"`
}

func (s ClassSession) IsCancellable(now time.Time) bool {
	return s.CancelledAt == nil && s.StartsAt.After(now)
}

type BookingStatus string

const (
	BookingBooked    BookingStatus = "booked"
	BookingCancelled BookingStatus = "cancelled"
	BookingCompleted BookingStatus = "completed"
)

type CancellationReason string

const (
	CancelReasonNone             CancellationReason = ""
	CancelReasonMemberCancelled  CancellationReason = "member_cancelled"
	CancelReasonClassCancelled   CancellationReason = "class_cancelled"
	CancelReasonMembershipRefund CancellationReason = "membership_refund"
)

type Booking struct {
	ID                 string             `bson:"_id"`
	SessionID          string             `bson:"sessionId"`
	AccountID          string             `bson:"accountId"`
	StoreID            string             `bson:"storeId"`
	CourseName         string             `bson:"courseName"`
	StoreName          string             `bson:"storeName"`
	CoachName          string             `bson:"coachName"`
	StartsAt           time.Time          `bson:"startsAt"`
	EndsAt             time.Time          `bson:"endsAt"`
	Status             BookingStatus      `bson:"status"`
	CancellationReason CancellationReason `bson:"cancellationReason,omitempty"`
	IdempotencyKey     string             `bson:"idempotencyKey"`
	CreatedAt          time.Time          `bson:"createdAt"`
	CancelledAt        *time.Time         `bson:"cancelledAt,omitempty"`
}

func (b Booking) EffectiveStatus(now time.Time) BookingStatus {
	if b.Status == BookingCancelled {
		return BookingCancelled
	}
	if !b.EndsAt.After(now) {
		return BookingCompleted
	}
	return BookingBooked
}

func (b Booking) IsCancellable(now time.Time) bool {
	return b.Status == BookingBooked && b.StartsAt.After(now)
}

type Product struct {
	ID             string `bson:"_id"`
	StoreID        string `bson:"storeId"`
	StoreName      string `bson:"storeName"`
	Name           string `bson:"name"`
	PriceCents     int64  `bson:"priceCents"`
	DurationDays   int    `bson:"durationDays"`
	Active         bool   `bson:"active"`
	IdempotencyKey string `bson:"idempotencyKey,omitempty"`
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
	RefundOwedDays   int         `bson:"refundOwedDays,omitempty"`
}

type CardStatus string

const (
	CardActive   CardStatus = "active"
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
	OwedDays  int        `bson:"owedDays,omitempty"`
	UpdatedAt time.Time  `bson:"updatedAt"`
}

func (c Card) IsActiveAt(at time.Time) bool {
	return c.Status == CardActive && !c.StartsAt.After(at) && c.ExpiresAt.After(at)
}

type Pass struct {
	ID        string     `bson:"_id"`
	AccountID string     `bson:"accountId"`
	StoreID   string     `bson:"storeId"`
	TokenHash string     `bson:"tokenHash"`
	ExpiresAt time.Time  `bson:"expiresAt"`
	UsedAt    *time.Time `bson:"usedAt,omitempty"`
	CreatedAt time.Time  `bson:"createdAt"`
}

type AccessDenialReason string

const (
	DenialNone              AccessDenialReason = ""
	DenialInvalidPass       AccessDenialReason = "invalid_pass"
	DenialUnknownPass       AccessDenialReason = "unknown_pass"
	DenialStoreMismatch     AccessDenialReason = "store_mismatch"
	DenialExpired           AccessDenialReason = "expired"
	DenialAlreadyUsed       AccessDenialReason = "already_used"
	DenialNoValidMembership AccessDenialReason = "no_valid_membership"
)

type AccessRecord struct {
	ID           string             `bson:"_id"`
	AccountID    string             `bson:"accountId,omitempty"`
	AccountName  string             `bson:"accountName,omitempty"`
	StoreID      string             `bson:"storeId"`
	StoreName    string             `bson:"storeName,omitempty"`
	DeviceName   string             `bson:"deviceName"`
	Allowed      bool               `bson:"allowed"`
	DenialReason AccessDenialReason `bson:"denialReason,omitempty"`
	VerifiedAt   time.Time          `bson:"verifiedAt"`
}
