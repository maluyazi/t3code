package service

import (
	"context"
	"errors"
	"time"

	"app/services/lefit/internal/domain"
)

type BookingService struct {
	UOW domain.UnitOfWork
	Now func() time.Time
}

func NewBookingService(uow domain.UnitOfWork) *BookingService {
	return &BookingService{UOW: uow, Now: time.Now}
}

func (s *BookingService) ListStores(ctx context.Context, page domain.Page) ([]domain.Store, error) {
	return s.UOW.Catalog().ListStores(ctx, page)
}

func (s *BookingService) CreateStore(ctx context.Context, name, address, idempotencyKey string) (domain.Store, error) {
	name, err := required(name, "store name", 80)
	if err != nil {
		return domain.Store{}, err
	}
	address, err = required(address, "store address", 200)
	if err != nil {
		return domain.Store{}, err
	}
	key, err := optionalIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Store{}, err
	}
	if key != "" {
		if existing, err := s.UOW.Catalog().StoreByIdempotency(ctx, key); err == nil {
			return existing, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return domain.Store{}, err
		}
	}
	value := domain.Store{ID: newID(), Name: name, Address: address, IdempotencyKey: key, CreatedAt: s.Now().UTC()}
	if err := s.UOW.Catalog().InsertStore(ctx, value); err != nil {
		if errors.Is(err, domain.ErrConflict) && key != "" {
			if existing, lookupErr := s.UOW.Catalog().StoreByIdempotency(ctx, key); lookupErr == nil {
				return existing, nil
			}
		}
		return domain.Store{}, err
	}
	return value, nil
}

func (s *BookingService) UpdateStore(ctx context.Context, id, name, address string) (domain.Store, error) {
	name, err := required(name, "store name", 80)
	if err != nil {
		return domain.Store{}, err
	}
	address, err = required(address, "store address", 200)
	if err != nil {
		return domain.Store{}, err
	}
	var updated domain.Store
	err = s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Catalog().StoreByID(txCtx, id)
		if err != nil {
			return err
		}
		nameChanged := current.Name != name
		current.Name, current.Address = name, address
		if err := repos.Catalog().UpdateStore(txCtx, current); err != nil {
			return err
		}
		if nameChanged {
			now := s.Now().UTC()
			if err := repos.Catalog().SyncStoreNameInFutureSessions(txCtx, current.ID, current.Name, now); err != nil {
				return err
			}
			if err := repos.Bookings().SyncStoreNameInFutureBookings(txCtx, current.ID, current.Name, now); err != nil {
				return err
			}
			if err := repos.Payments().SyncStoreNameInProductsAndCards(txCtx, current.ID, current.Name); err != nil {
				return err
			}
		}
		updated = current
		return nil
	})
	return updated, err
}

func (s *BookingService) ListCourses(ctx context.Context, page domain.Page) ([]domain.Course, error) {
	return s.UOW.Catalog().ListCourses(ctx, page)
}

func (s *BookingService) CreateCourse(ctx context.Context, name, description, coachName, coachBio, idempotencyKey string) (domain.Course, error) {
	course, err := validateCourse(name, description, coachName, coachBio)
	if err != nil {
		return domain.Course{}, err
	}
	key, err := optionalIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Course{}, err
	}
	if key != "" {
		if existing, err := s.UOW.Catalog().CourseByIdempotency(ctx, key); err == nil {
			return existing, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return domain.Course{}, err
		}
	}
	course.ID = newID()
	course.IdempotencyKey = key
	if err := s.UOW.Catalog().InsertCourse(ctx, course); err != nil {
		if errors.Is(err, domain.ErrConflict) && key != "" {
			if existing, lookupErr := s.UOW.Catalog().CourseByIdempotency(ctx, key); lookupErr == nil {
				return existing, nil
			}
		}
		return domain.Course{}, err
	}
	return course, nil
}

func (s *BookingService) UpdateCourse(ctx context.Context, id, name, description, coachName, coachBio string) (domain.Course, error) {
	validated, err := validateCourse(name, description, coachName, coachBio)
	if err != nil {
		return domain.Course{}, err
	}
	var updated domain.Course
	err = s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Catalog().CourseByID(txCtx, id)
		if err != nil {
			return err
		}
		displayChanged := current.Name != validated.Name || current.CoachName != validated.CoachName
		validated.ID = current.ID
		validated.IdempotencyKey = current.IdempotencyKey
		if err := repos.Catalog().UpdateCourse(txCtx, validated); err != nil {
			return err
		}
		if displayChanged {
			now := s.Now().UTC()
			sessionIDs, err := repos.Catalog().SyncCourseInFutureSessions(txCtx, validated.ID, validated.Name, validated.CoachName, now)
			if err != nil {
				return err
			}
			if err := repos.Bookings().SyncCourseInFutureBookings(txCtx, sessionIDs, validated.Name, validated.CoachName, now); err != nil {
				return err
			}
		}
		updated = validated
		return nil
	})
	return updated, err
}

func (s *BookingService) ListSessions(ctx context.Context, storeID string, from time.Time, page domain.Page) ([]domain.ClassSession, error) {
	if from.IsZero() {
		from = s.Now().Add(-24 * time.Hour)
	}
	return s.UOW.Catalog().ListSessions(ctx, storeID, from, page)
}

func (s *BookingService) CreateSession(ctx context.Context, courseID, storeID string, startsAt, endsAt time.Time, capacity int, idempotencyKey string) (domain.ClassSession, error) {
	if capacity < 1 || capacity > 500 || startsAt.IsZero() || endsAt.IsZero() {
		return domain.ClassSession{}, domain.InvalidArgument("invalid session time or capacity")
	}
	if !startsAt.After(s.Now()) || !endsAt.After(startsAt) || endsAt.Sub(startsAt) > 12*time.Hour {
		return domain.ClassSession{}, domain.InvalidArgument("session must be in the future and last at most 12 hours")
	}
	key, err := optionalIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.ClassSession{}, err
	}
	if key != "" {
		if existing, err := s.UOW.Catalog().SessionByIdempotency(ctx, key); err == nil {
			return existing, nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return domain.ClassSession{}, err
		}
	}
	store, err := s.UOW.Catalog().StoreByID(ctx, storeID)
	if err != nil {
		return domain.ClassSession{}, err
	}
	course, err := s.UOW.Catalog().CourseByID(ctx, courseID)
	if err != nil {
		return domain.ClassSession{}, err
	}
	value := domain.ClassSession{
		ID:             newID(),
		CourseID:       course.ID,
		StoreID:        store.ID,
		CourseName:     course.Name,
		StoreName:      store.Name,
		CoachName:      course.CoachName,
		StartsAt:       startsAt.UTC(),
		EndsAt:         endsAt.UTC(),
		Capacity:       capacity,
		IdempotencyKey: key,
	}
	if err := s.UOW.Catalog().InsertSession(ctx, value); err != nil {
		if errors.Is(err, domain.ErrConflict) && key != "" {
			if existing, lookupErr := s.UOW.Catalog().SessionByIdempotency(ctx, key); lookupErr == nil {
				return existing, nil
			}
		}
		return domain.ClassSession{}, err
	}
	return value, nil
}

func (s *BookingService) CancelSession(ctx context.Context, sessionID string) (domain.ClassSession, error) {
	var value domain.ClassSession
	err := s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		current, err := repos.Catalog().SessionByID(txCtx, sessionID)
		if err != nil {
			return err
		}
		if current.CancelledAt != nil {
			value = current
			return nil
		}
		now := s.Now().UTC()
		if !current.IsCancellable(now) {
			return domain.FailedPrecondition("cannot cancel a class session that has already started")
		}
		current.CancelledAt = &now
		if err := repos.Catalog().UpdateSession(txCtx, current); err != nil {
			return err
		}
		bookings, err := repos.Bookings().ListBookingsBySession(txCtx, current.ID)
		if err != nil {
			return err
		}
		for _, booking := range bookings {
			if booking.Status != domain.BookingBooked {
				continue
			}
			booking.Status = domain.BookingCancelled
			booking.CancellationReason = domain.CancelReasonClassCancelled
			booking.CancelledAt = &now
			if err := repos.Bookings().UpdateBooking(txCtx, booking); err != nil {
				return err
			}
		}
		value = current
		return nil
	})
	return value, err
}

func (s *BookingService) CreateBooking(ctx context.Context, accountID, sessionID, idempotencyKey string) (domain.Booking, error) {
	key, err := requiredIdempotencyKey(idempotencyKey)
	if err != nil {
		return domain.Booking{}, err
	}
	if err := s.UOW.EnsureAccountLock(ctx, accountID); err != nil {
		return domain.Booking{}, err
	}
	var value domain.Booking
	err = s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		if existing, err := repos.Bookings().BookingByIdempotency(txCtx, accountID, key); err == nil {
			if existing.SessionID != sessionID {
				return domain.AlreadyExists("idempotency key belongs to another booking")
			}
			value = existing
			return nil
		} else if !errors.Is(err, domain.ErrNotFound) {
			return err
		}
		if err := repos.AcquireAccountLock(txCtx, accountID); err != nil {
			return err
		}
		session, err := repos.Catalog().SessionByID(txCtx, sessionID)
		if err != nil {
			return err
		}
		now := s.Now().UTC()
		if session.CancelledAt != nil || !session.StartsAt.After(now) {
			return domain.FailedPrecondition("class session is not open for booking")
		}
		card, err := repos.Payments().CardByAccountStore(txCtx, accountID, session.StoreID)
		if err != nil || !card.IsActiveAt(session.StartsAt) {
			return domain.FailedPrecondition("an active membership card must cover the class start time")
		}
		if overlap, err := repos.Bookings().FindOverlappingBooking(txCtx, accountID, session.StartsAt, session.EndsAt); err == nil {
			if overlap.SessionID == session.ID {
				return domain.AlreadyExists("class session is already booked")
			}
			return domain.FailedPrecondition("booking overlaps another class")
		} else if !errors.Is(err, domain.ErrNotFound) {
			return err
		}
		if err := repos.Catalog().ReserveCapacity(txCtx, session.ID); err != nil {
			return err
		}
		value = domain.Booking{
			ID:             newID(),
			SessionID:      session.ID,
			AccountID:      accountID,
			StoreID:        session.StoreID,
			CourseName:     session.CourseName,
			StoreName:      session.StoreName,
			CoachName:      session.CoachName,
			StartsAt:       session.StartsAt,
			EndsAt:         session.EndsAt,
			Status:         domain.BookingBooked,
			IdempotencyKey: key,
			CreatedAt:      now,
		}
		return repos.Bookings().InsertBooking(txCtx, value)
	})
	if errors.Is(err, domain.ErrConflict) {
		if existing, lookupErr := s.UOW.Bookings().BookingByIdempotency(ctx, accountID, key); lookupErr == nil && existing.SessionID == sessionID {
			return existing, nil
		}
	}
	return value, err
}

func (s *BookingService) CancelBooking(ctx context.Context, accountID, bookingID string) (domain.Booking, error) {
	var value domain.Booking
	err := s.UOW.Transaction(ctx, func(txCtx context.Context, repos domain.Repositories) error {
		booking, err := repos.Bookings().BookingByID(txCtx, bookingID)
		if err != nil {
			return err
		}
		if booking.AccountID != accountID {
			return domain.NotFound("booking not found")
		}
		if booking.Status == domain.BookingCancelled {
			value = booking
			return nil
		}
		now := s.Now().UTC()
		if !booking.IsCancellable(now) {
			return domain.FailedPrecondition("a booking cannot be cancelled after the class starts")
		}
		booking.Status = domain.BookingCancelled
		booking.CancellationReason = domain.CancelReasonMemberCancelled
		booking.CancelledAt = &now
		if err := repos.Bookings().UpdateBooking(txCtx, booking); err != nil {
			return err
		}
		if err := repos.Catalog().ReleaseCapacity(txCtx, booking.SessionID); err != nil {
			return err
		}
		value = booking
		return nil
	})
	return value, err
}

func (s *BookingService) ListMyBookings(ctx context.Context, accountID string, page domain.Page) ([]domain.Booking, error) {
	return s.UOW.Bookings().ListBookingsByAccount(ctx, accountID, page)
}

func (s *BookingService) ListSessionBookings(ctx context.Context, sessionID string) ([]domain.Booking, error) {
	return s.UOW.Bookings().ListBookingsBySession(ctx, sessionID)
}

func validateCourse(name, description, coachName, coachBio string) (domain.Course, error) {
	n, err := required(name, "course name", 80)
	if err != nil {
		return domain.Course{}, err
	}
	d, err := required(description, "course description", 400)
	if err != nil {
		return domain.Course{}, err
	}
	cn, err := required(coachName, "coach name", 60)
	if err != nil {
		return domain.Course{}, err
	}
	cb, err := required(coachBio, "coach bio", 300)
	if err != nil {
		return domain.Course{}, err
	}
	return domain.Course{Name: n, Description: d, CoachName: cn, CoachBio: cb}, nil
}
