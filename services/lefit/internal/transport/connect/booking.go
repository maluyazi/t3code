package connectapi

import (
	"context"
	"time"

	"app/infra/go-mongo/pkg/auth"
	bookingv1 "app/services/lefit/gen/lefit/booking/v1"
	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/service"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type BookingHandler struct {
	Service *service.BookingService
}

func NewBookingHandler(svc *service.BookingService) *BookingHandler {
	return &BookingHandler{Service: svc}
}

func (h *BookingHandler) ListStores(ctx context.Context, req *connect.Request[bookingv1.ListStoresRequest]) (*connect.Response[bookingv1.ListStoresResponse], error) {
	if _, err := auth.RequireAnyRole(ctx, domain.RoleMember, domain.RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListStores(ctx, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &bookingv1.ListStoresResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Stores = append(res.Stores, storeMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *BookingHandler) CreateStore(ctx context.Context, req *connect.Request[bookingv1.CreateStoreRequest]) (*connect.Response[bookingv1.CreateStoreResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.CreateStore(ctx, req.Msg.Name, req.Msg.Address, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CreateStoreResponse{Store: storeMessage(value)}), nil
}

func (h *BookingHandler) UpdateStore(ctx context.Context, req *connect.Request[bookingv1.UpdateStoreRequest]) (*connect.Response[bookingv1.UpdateStoreResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.UpdateStore(ctx, req.Msg.Id, req.Msg.Name, req.Msg.Address)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.UpdateStoreResponse{Store: storeMessage(value)}), nil
}

func (h *BookingHandler) ListCourses(ctx context.Context, req *connect.Request[bookingv1.ListCoursesRequest]) (*connect.Response[bookingv1.ListCoursesResponse], error) {
	if _, err := auth.RequireAnyRole(ctx, domain.RoleMember, domain.RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListCourses(ctx, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &bookingv1.ListCoursesResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Courses = append(res.Courses, courseMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *BookingHandler) CreateCourse(ctx context.Context, req *connect.Request[bookingv1.CreateCourseRequest]) (*connect.Response[bookingv1.CreateCourseResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.CreateCourse(ctx, req.Msg.Name, req.Msg.Description, req.Msg.CoachName, req.Msg.CoachBio, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CreateCourseResponse{Course: courseMessage(value)}), nil
}

func (h *BookingHandler) UpdateCourse(ctx context.Context, req *connect.Request[bookingv1.UpdateCourseRequest]) (*connect.Response[bookingv1.UpdateCourseResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.UpdateCourse(ctx, req.Msg.Id, req.Msg.Name, req.Msg.Description, req.Msg.CoachName, req.Msg.CoachBio)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.UpdateCourseResponse{Course: courseMessage(value)}), nil
}

func (h *BookingHandler) ListSessions(ctx context.Context, req *connect.Request[bookingv1.ListSessionsRequest]) (*connect.Response[bookingv1.ListSessionsResponse], error) {
	if _, err := auth.RequireAnyRole(ctx, domain.RoleMember, domain.RoleAdmin); err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	var from time.Time
	if req.Msg.From != nil {
		from = req.Msg.From.AsTime()
	}
	values, err := h.Service.ListSessions(ctx, req.Msg.StoreId, from, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &bookingv1.ListSessionsResponse{NextPageToken: nextToken(page, len(values))}
	for _, value := range trimPage(values, page) {
		res.Sessions = append(res.Sessions, sessionMessage(value))
	}
	return connect.NewResponse(res), nil
}

func (h *BookingHandler) CreateSession(ctx context.Context, req *connect.Request[bookingv1.CreateSessionRequest]) (*connect.Response[bookingv1.CreateSessionResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	var startsAt, endsAt time.Time
	if req.Msg.StartsAt != nil {
		startsAt = req.Msg.StartsAt.AsTime()
	}
	if req.Msg.EndsAt != nil {
		endsAt = req.Msg.EndsAt.AsTime()
	}
	value, err := h.Service.CreateSession(ctx, req.Msg.CourseId, req.Msg.StoreId, startsAt, endsAt, int(req.Msg.Capacity), req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CreateSessionResponse{Session: sessionMessage(value)}), nil
}

func (h *BookingHandler) CancelSession(ctx context.Context, req *connect.Request[bookingv1.CancelSessionRequest]) (*connect.Response[bookingv1.CancelSessionResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	value, err := h.Service.CancelSession(ctx, req.Msg.Id)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CancelSessionResponse{Session: sessionMessage(value)}), nil
}

func (h *BookingHandler) CreateBooking(ctx context.Context, req *connect.Request[bookingv1.CreateBookingRequest]) (*connect.Response[bookingv1.CreateBookingResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	value, err := h.Service.CreateBooking(ctx, account.ID, req.Msg.SessionId, req.Msg.IdempotencyKey)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CreateBookingResponse{Booking: bookingMessage(value, h.Service.Now())}), nil
}

func (h *BookingHandler) CancelBooking(ctx context.Context, req *connect.Request[bookingv1.CancelBookingRequest]) (*connect.Response[bookingv1.CancelBookingResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	value, err := h.Service.CancelBooking(ctx, account.ID, req.Msg.BookingId)
	if err != nil {
		return nil, toConnectError(err)
	}
	return connect.NewResponse(&bookingv1.CancelBookingResponse{Booking: bookingMessage(value, h.Service.Now())}), nil
}

func (h *BookingHandler) ListMyBookings(ctx context.Context, req *connect.Request[bookingv1.ListMyBookingsRequest]) (*connect.Response[bookingv1.ListMyBookingsResponse], error) {
	account, err := auth.RequireRole(ctx, domain.RoleMember)
	if err != nil {
		return nil, err
	}
	page, err := pageOptions(req.Msg.PageSize, req.Msg.PageToken)
	if err != nil {
		return nil, err
	}
	values, err := h.Service.ListMyBookings(ctx, account.ID, page)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &bookingv1.ListMyBookingsResponse{NextPageToken: nextToken(page, len(values))}
	now := h.Service.Now()
	for _, value := range trimPage(values, page) {
		res.Bookings = append(res.Bookings, bookingMessage(value, now))
	}
	return connect.NewResponse(res), nil
}

func (h *BookingHandler) ListSessionBookings(ctx context.Context, req *connect.Request[bookingv1.ListSessionBookingsRequest]) (*connect.Response[bookingv1.ListSessionBookingsResponse], error) {
	if _, err := auth.RequireRole(ctx, domain.RoleAdmin); err != nil {
		return nil, err
	}
	values, err := h.Service.ListSessionBookings(ctx, req.Msg.SessionId)
	if err != nil {
		return nil, toConnectError(err)
	}
	res := &bookingv1.ListSessionBookingsResponse{}
	now := h.Service.Now()
	for _, value := range values {
		res.Bookings = append(res.Bookings, bookingMessage(value, now))
	}
	return connect.NewResponse(res), nil
}

func storeMessage(value domain.Store) *bookingv1.Store {
	return &bookingv1.Store{Id: value.ID, Name: value.Name, Address: value.Address, CreatedAt: timestamppb.New(value.CreatedAt)}
}
func courseMessage(value domain.Course) *bookingv1.Course {
	return &bookingv1.Course{Id: value.ID, Name: value.Name, Description: value.Description, CoachName: value.CoachName, CoachBio: value.CoachBio}
}
func sessionMessage(value domain.ClassSession) *bookingv1.ClassSession {
	msg := &bookingv1.ClassSession{
		Id:          value.ID,
		CourseId:    value.CourseID,
		StoreId:     value.StoreID,
		CourseName:  value.CourseName,
		StoreName:   value.StoreName,
		CoachName:   value.CoachName,
		StartsAt:    timestamppb.New(value.StartsAt),
		EndsAt:      timestamppb.New(value.EndsAt),
		Capacity:    int32(value.Capacity),
		BookedCount: int32(value.BookedCount),
	}
	if value.CancelledAt != nil {
		msg.CancelledAt = timestamppb.New(*value.CancelledAt)
	}
	return msg
}
func bookingMessage(value domain.Booking, now time.Time) *bookingv1.Booking {
	var status bookingv1.BookingStatus
	switch value.EffectiveStatus(now) {
	case domain.BookingCancelled:
		status = bookingv1.BookingStatus_BOOKING_STATUS_CANCELLED
	case domain.BookingCompleted:
		status = bookingv1.BookingStatus_BOOKING_STATUS_COMPLETED
	default:
		status = bookingv1.BookingStatus_BOOKING_STATUS_BOOKED
	}
	msg := &bookingv1.Booking{
		Id:                 value.ID,
		SessionId:          value.SessionID,
		AccountId:          value.AccountID,
		StoreId:            value.StoreID,
		CourseName:         value.CourseName,
		StoreName:          value.StoreName,
		CoachName:          value.CoachName,
		StartsAt:           timestamppb.New(value.StartsAt),
		EndsAt:             timestamppb.New(value.EndsAt),
		Status:             status,
		CancellationReason: cancelReasonProto(value.CancellationReason),
		CreatedAt:          timestamppb.New(value.CreatedAt),
	}
	if value.CancelledAt != nil {
		msg.CancelledAt = timestamppb.New(*value.CancelledAt)
	}
	return msg
}
func cancelReasonProto(reason domain.CancellationReason) bookingv1.CancellationReason {
	switch reason {
	case domain.CancelReasonMemberCancelled:
		return bookingv1.CancellationReason_CANCELLATION_REASON_MEMBER_CANCELLED
	case domain.CancelReasonClassCancelled:
		return bookingv1.CancellationReason_CANCELLATION_REASON_CLASS_CANCELLED
	case domain.CancelReasonMembershipRefund:
		return bookingv1.CancellationReason_CANCELLATION_REASON_MEMBERSHIP_REFUND
	default:
		return bookingv1.CancellationReason_CANCELLATION_REASON_UNSPECIFIED
	}
}
