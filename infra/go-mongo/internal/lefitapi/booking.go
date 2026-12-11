package lefitapi

import (
	"context"
	"errors"
	"time"

	bookingv1 "app/infra/go-mongo/gen/lefit/booking/v1"
	"app/infra/go-mongo/internal/lefit"
	basestore "app/infra/go-mongo/internal/store"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type BookingService struct {
	Accounts basestore.Store
	Data     lefit.Database
	Now      func() time.Time
}

func NewBooking(accounts basestore.Store, data lefit.Database) *BookingService {
	return &BookingService{Accounts: accounts, Data: data, Now: time.Now}
}

func (s *BookingService) ListStores(ctx context.Context, request *connect.Request[bookingv1.ListStoresRequest]) (*connect.Response[bookingv1.ListStoresResponse], error) {
	if _, err := authenticateEither(ctx, s.Accounts, request.Header(), s.Now()); err != nil {
		return nil, err
	}
	page, err := pageOptions(request.Msg.PageSize, request.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	response := &bookingv1.ListStoresResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListStores(page)
		if err != nil {
			return err
		}
		response.NextPageToken = nextToken(page, len(values))
		for _, value := range trimPage(values, page) {
			response.Stores = append(response.Stores, storeMessage(value))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *BookingService) CreateStore(ctx context.Context, request *connect.Request[bookingv1.CreateStoreRequest]) (*connect.Response[bookingv1.Store], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	name, err := required(request.Msg.Name, "store name", 80)
	if err != nil {
		return nil, err
	}
	address, err := required(request.Msg.Address, "store address", 200)
	if err != nil {
		return nil, err
	}
	value := lefit.Store{ID: newID(), Name: name, Address: address, CreatedAt: s.Now().UTC()}
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error { return repository.InsertStore(value) })
	return connect.NewResponse(storeMessage(value)), domainError(err)
}
func (s *BookingService) UpdateStore(ctx context.Context, request *connect.Request[bookingv1.UpdateStoreRequest]) (*connect.Response[bookingv1.Store], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	name, err := required(request.Msg.Name, "store name", 80)
	if err != nil {
		return nil, err
	}
	address, err := required(request.Msg.Address, "store address", 200)
	if err != nil {
		return nil, err
	}
	var value lefit.Store
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		current, err := repository.StoreByID(request.Msg.Id)
		if err != nil {
			return err
		}
		current.Name, current.Address = name, address
		value = current
		return repository.UpdateStore(current)
	})
	return connect.NewResponse(storeMessage(value)), domainError(err)
}
func (s *BookingService) ListCourses(ctx context.Context, request *connect.Request[bookingv1.ListCoursesRequest]) (*connect.Response[bookingv1.ListCoursesResponse], error) {
	if _, err := authenticateEither(ctx, s.Accounts, request.Header(), s.Now()); err != nil {
		return nil, err
	}
	page, err := pageOptions(request.Msg.PageSize, request.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	response := &bookingv1.ListCoursesResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListCourses(page)
		if err != nil {
			return err
		}
		response.NextPageToken = nextToken(page, len(values))
		for _, value := range trimPage(values, page) {
			response.Courses = append(response.Courses, courseMessage(value))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *BookingService) CreateCourse(ctx context.Context, request *connect.Request[bookingv1.CreateCourseRequest]) (*connect.Response[bookingv1.Course], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	value, err := courseFrom(request.Msg.Name, request.Msg.Description, request.Msg.CoachName, request.Msg.CoachBio)
	if err != nil {
		return nil, err
	}
	value.ID = newID()
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error { return repository.InsertCourse(value) })
	return connect.NewResponse(courseMessage(value)), domainError(err)
}
func (s *BookingService) UpdateCourse(ctx context.Context, request *connect.Request[bookingv1.UpdateCourseRequest]) (*connect.Response[bookingv1.Course], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	value, err := courseFrom(request.Msg.Name, request.Msg.Description, request.Msg.CoachName, request.Msg.CoachBio)
	if err != nil {
		return nil, err
	}
	value.ID = request.Msg.Id
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		if _, err := repository.CourseByID(value.ID); err != nil {
			return err
		}
		return repository.UpdateCourse(value)
	})
	return connect.NewResponse(courseMessage(value)), domainError(err)
}
func (s *BookingService) ListSessions(ctx context.Context, request *connect.Request[bookingv1.ListSessionsRequest]) (*connect.Response[bookingv1.ListSessionsResponse], error) {
	if _, err := authenticateEither(ctx, s.Accounts, request.Header(), s.Now()); err != nil {
		return nil, err
	}
	page, err := pageOptions(request.Msg.PageSize, request.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	from := s.Now().Add(-24 * time.Hour)
	if request.Msg.From != nil {
		from = request.Msg.From.AsTime()
	}
	response := &bookingv1.ListSessionsResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListSessions(request.Msg.StoreId, from, page)
		if err != nil {
			return err
		}
		response.NextPageToken = nextToken(page, len(values))
		for _, value := range trimPage(values, page) {
			response.Sessions = append(response.Sessions, sessionMessage(value))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *BookingService) CreateSession(ctx context.Context, request *connect.Request[bookingv1.CreateSessionRequest]) (*connect.Response[bookingv1.ClassSession], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	if request.Msg.StartsAt == nil || request.Msg.EndsAt == nil || request.Msg.Capacity < 1 || request.Msg.Capacity > 500 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid session time or capacity"))
	}
	startsAt, endsAt := request.Msg.StartsAt.AsTime(), request.Msg.EndsAt.AsTime()
	if !startsAt.After(s.Now()) || !endsAt.After(startsAt) || endsAt.Sub(startsAt) > 12*time.Hour {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("session must be in the future and last at most 12 hours"))
	}
	var value lefit.ClassSession
	err := s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		store, err := repository.StoreByID(request.Msg.StoreId)
		if err != nil {
			return err
		}
		course, err := repository.CourseByID(request.Msg.CourseId)
		if err != nil {
			return err
		}
		value = lefit.ClassSession{ID: newID(), CourseID: course.ID, StoreID: store.ID, CourseName: course.Name, StoreName: store.Name, CoachName: course.CoachName, StartsAt: startsAt.UTC(), EndsAt: endsAt.UTC(), Capacity: int(request.Msg.Capacity)}
		return repository.InsertSession(value)
	})
	return connect.NewResponse(sessionMessage(value)), domainError(err)
}
func (s *BookingService) CancelSession(ctx context.Context, request *connect.Request[bookingv1.CancelSessionRequest]) (*connect.Response[bookingv1.ClassSession], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	var value lefit.ClassSession
	err := s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		current, err := repository.SessionByID(request.Msg.Id)
		if err != nil {
			return err
		}
		if current.CancelledAt != nil {
			value = current
			return nil
		}
		now := s.Now().UTC()
		current.CancelledAt = &now
		if err := repository.UpdateSession(current); err != nil {
			return err
		}
		bookings, err := repository.ListBookingsBySession(current.ID)
		if err != nil {
			return err
		}
		for _, booking := range bookings {
			if booking.Status != lefit.BookingBooked {
				continue
			}
			booking.Status = lefit.BookingCancelled
			booking.CancellationReason = "class_cancelled"
			booking.CancelledAt = &now
			if err := repository.UpdateBooking(booking); err != nil {
				return err
			}
		}
		value = current
		return nil
	})
	return connect.NewResponse(sessionMessage(value)), domainError(err)
}
func (s *BookingService) CreateBooking(ctx context.Context, request *connect.Request[bookingv1.CreateBookingRequest]) (*connect.Response[bookingv1.Booking], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	key, err := idempotencyKey(request.Msg.IdempotencyKey)
	if err != nil {
		return nil, err
	}
	var value lefit.Booking
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		if existing, err := repository.BookingByIdempotency(account.ID, key); err == nil {
			if existing.SessionID != request.Msg.SessionId {
				return connect.NewError(connect.CodeAlreadyExists, errors.New("idempotency key belongs to another booking"))
			}
			value = existing
			return nil
		} else if !errors.Is(err, lefit.ErrNotFound) {
			return err
		}
		session, err := repository.SessionByID(request.Msg.SessionId)
		if err != nil {
			return err
		}
		now := s.Now().UTC()
		if session.CancelledAt != nil || !session.StartsAt.After(now) {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("class session is not open for booking"))
		}
		card, err := repository.CardByAccountStore(account.ID, session.StoreID)
		if err != nil || card.Status != lefit.CardActive || card.StartsAt.After(session.StartsAt) || card.ExpiresAt.Before(session.StartsAt) {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("an active membership card must cover the class start time"))
		}
		bookings, err := repository.ListBookingsByAccount(account.ID, lefit.Page{Limit: 10000})
		if err != nil {
			return err
		}
		for _, booking := range bookings {
			if booking.Status != lefit.BookingBooked {
				continue
			}
			if booking.SessionID == session.ID {
				return connect.NewError(connect.CodeAlreadyExists, errors.New("class session is already booked"))
			}
			if booking.StartsAt.Before(session.EndsAt) && session.StartsAt.Before(booking.EndsAt) {
				return connect.NewError(connect.CodeFailedPrecondition, errors.New("booking overlaps another class"))
			}
		}
		if err := repository.ReserveCapacity(session.ID); err != nil {
			return err
		}
		value = lefit.Booking{ID: newID(), SessionID: session.ID, AccountID: account.ID, StoreID: session.StoreID, CourseName: session.CourseName, StoreName: session.StoreName, CoachName: session.CoachName, StartsAt: session.StartsAt, EndsAt: session.EndsAt, Status: lefit.BookingBooked, IdempotencyKey: key, CreatedAt: now}
		return repository.InsertBooking(value)
	})
	if errors.Is(err, lefit.ErrConflict) {
		lookupErr := s.Data.View(ctx, func(repository lefit.Repository) error {
			existing, err := repository.BookingByIdempotency(account.ID, key)
			if err == nil && existing.SessionID == request.Msg.SessionId {
				value = existing
			}
			return err
		})
		if lookupErr == nil && value.ID != "" {
			err = nil
		}
	}
	if err != nil {
		return nil, domainError(err)
	}
	return connect.NewResponse(bookingMessage(value, s.Now())), nil
}
func (s *BookingService) CancelBooking(ctx context.Context, request *connect.Request[bookingv1.CancelBookingRequest]) (*connect.Response[bookingv1.Booking], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	var value lefit.Booking
	err = s.Data.Transaction(ctx, func(repository lefit.Repository) error {
		booking, err := repository.BookingByID(request.Msg.BookingId)
		if err != nil {
			return err
		}
		if booking.AccountID != account.ID {
			return connect.NewError(connect.CodeNotFound, errors.New("booking not found"))
		}
		if booking.Status == lefit.BookingCancelled {
			value = booking
			return nil
		}
		if booking.Status != lefit.BookingBooked || !booking.StartsAt.After(s.Now()) {
			return connect.NewError(connect.CodeFailedPrecondition, errors.New("a booking cannot be cancelled after the class starts"))
		}
		now := s.Now().UTC()
		booking.Status = lefit.BookingCancelled
		booking.CancellationReason = "member_cancelled"
		booking.CancelledAt = &now
		if err := repository.UpdateBooking(booking); err != nil {
			return err
		}
		if err := repository.ReleaseCapacity(booking.SessionID); err != nil {
			return err
		}
		value = booking
		return nil
	})
	return connect.NewResponse(bookingMessage(value, s.Now())), domainError(err)
}
func (s *BookingService) ListMyBookings(ctx context.Context, request *connect.Request[bookingv1.ListMyBookingsRequest]) (*connect.Response[bookingv1.ListMyBookingsResponse], error) {
	account, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleMember)
	if err != nil {
		return nil, err
	}
	page, err := pageOptions(request.Msg.PageSize, request.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	response := &bookingv1.ListMyBookingsResponse{}
	err = s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListBookingsByAccount(account.ID, page)
		if err != nil {
			return err
		}
		response.NextPageToken = nextToken(page, len(values))
		for _, value := range trimPage(values, page) {
			response.Bookings = append(response.Bookings, bookingMessage(value, s.Now()))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}
func (s *BookingService) ListSessionBookings(ctx context.Context, request *connect.Request[bookingv1.ListSessionBookingsRequest]) (*connect.Response[bookingv1.ListSessionBookingsResponse], error) {
	if _, err := authenticate(ctx, s.Accounts, request.Header(), s.Now(), RoleAdmin); err != nil {
		return nil, err
	}
	response := &bookingv1.ListSessionBookingsResponse{}
	err := s.Data.View(ctx, func(repository lefit.Repository) error {
		values, err := repository.ListBookingsBySession(request.Msg.SessionId)
		if err != nil {
			return err
		}
		for _, value := range values {
			response.Bookings = append(response.Bookings, bookingMessage(value, s.Now()))
		}
		return nil
	})
	return connect.NewResponse(response), domainError(err)
}

func courseFrom(name, description, coachName, coachBio string) (lefit.Course, error) {
	name, err := required(name, "course name", 80)
	if err != nil {
		return lefit.Course{}, err
	}
	description, err = required(description, "course description", 1000)
	if err != nil {
		return lefit.Course{}, err
	}
	coachName, err = required(coachName, "coach name", 80)
	if err != nil {
		return lefit.Course{}, err
	}
	if len([]rune(coachBio)) > 1000 {
		return lefit.Course{}, connect.NewError(connect.CodeInvalidArgument, errors.New("coach bio is too long"))
	}
	return lefit.Course{Name: name, Description: description, CoachName: coachName, CoachBio: coachBio}, nil
}
func storeMessage(value lefit.Store) *bookingv1.Store {
	return &bookingv1.Store{Id: value.ID, Name: value.Name, Address: value.Address, CreatedAt: timestamppb.New(value.CreatedAt)}
}
func courseMessage(value lefit.Course) *bookingv1.Course {
	return &bookingv1.Course{Id: value.ID, Name: value.Name, Description: value.Description, CoachName: value.CoachName, CoachBio: value.CoachBio}
}
func sessionMessage(value lefit.ClassSession) *bookingv1.ClassSession {
	message := &bookingv1.ClassSession{Id: value.ID, CourseId: value.CourseID, StoreId: value.StoreID, CourseName: value.CourseName, StoreName: value.StoreName, CoachName: value.CoachName, StartsAt: timestamppb.New(value.StartsAt), EndsAt: timestamppb.New(value.EndsAt), Capacity: int32(value.Capacity), BookedCount: int32(value.BookedCount)}
	if value.CancelledAt != nil {
		message.CancelledAt = timestamppb.New(*value.CancelledAt)
	}
	return message
}
func bookingMessage(value lefit.Booking, now time.Time) *bookingv1.Booking {
	status := bookingv1.BookingStatus_BOOKING_STATUS_CANCELLED
	if value.Status == lefit.BookingBooked && value.EndsAt.After(now) {
		status = bookingv1.BookingStatus_BOOKING_STATUS_BOOKED
	}
	if value.Status == lefit.BookingBooked && !value.EndsAt.After(now) {
		status = bookingv1.BookingStatus_BOOKING_STATUS_COMPLETED
	}
	message := &bookingv1.Booking{Id: value.ID, SessionId: value.SessionID, AccountId: value.AccountID, StoreId: value.StoreID, CourseName: value.CourseName, StoreName: value.StoreName, CoachName: value.CoachName, StartsAt: timestamppb.New(value.StartsAt), EndsAt: timestamppb.New(value.EndsAt), Status: status, CancellationReason: value.CancellationReason, CreatedAt: timestamppb.New(value.CreatedAt)}
	if value.CancelledAt != nil {
		message.CancelledAt = timestamppb.New(*value.CancelledAt)
	}
	return message
}
