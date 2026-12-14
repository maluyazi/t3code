package memory

import (
	"context"
	"maps"
	"sort"
	"sync"
	"time"

	"app/services/lefit/internal/domain"
)

type dataState struct {
	stores   map[string]domain.Store
	courses  map[string]domain.Course
	sessions map[string]domain.ClassSession
	bookings map[string]domain.Booking
	products map[string]domain.Product
	orders   map[string]domain.Order
	cards    map[string]domain.Card
	passes   map[string]domain.Pass
	records  []domain.AccessRecord
}

func newDataState() dataState {
	return dataState{
		stores:   map[string]domain.Store{},
		courses:  map[string]domain.Course{},
		sessions: map[string]domain.ClassSession{},
		bookings: map[string]domain.Booking{},
		products: map[string]domain.Product{},
		orders:   map[string]domain.Order{},
		cards:    map[string]domain.Card{},
		passes:   map[string]domain.Pass{},
		records:  []domain.AccessRecord{},
	}
}

func (s dataState) clone() dataState {
	return dataState{
		stores:   maps.Clone(s.stores),
		courses:  maps.Clone(s.courses),
		sessions: maps.Clone(s.sessions),
		bookings: maps.Clone(s.bookings),
		products: maps.Clone(s.products),
		orders:   maps.Clone(s.orders),
		cards:    maps.Clone(s.cards),
		passes:   maps.Clone(s.passes),
		records:  append([]domain.AccessRecord(nil), s.records...),
	}
}

type Store struct {
	mu    sync.Mutex
	state dataState
}

func NewStore() *Store {
	return &Store{state: newDataState()}
}

func (s *Store) Catalog() domain.CatalogRepository {
	return &catalogRepo{mu: &s.mu, state: &s.state, locked: false}
}
func (s *Store) Bookings() domain.BookingRepository {
	return &bookingRepo{mu: &s.mu, state: &s.state, locked: false}
}
func (s *Store) Payments() domain.PaymentRepository {
	return &paymentRepo{mu: &s.mu, state: &s.state, locked: false}
}
func (s *Store) Access() domain.AccessRepository {
	return &accessRepo{mu: &s.mu, state: &s.state, locked: false}
}
func (s *Store) EnsureAccountLock(_ context.Context, _ string) error {
	return nil
}
func (s *Store) AcquireAccountLock(_ context.Context, _ string) error {
	return nil
}

func (s *Store) Transaction(ctx context.Context, fn func(context.Context, domain.Repositories) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	snapshot := s.state.clone()
	tx := &txRepos{state: &snapshot}
	if err := fn(ctx, tx); err != nil {
		return err
	}
	s.state = snapshot
	return nil
}

type txRepos struct{ state *dataState }

func (t *txRepos) Catalog() domain.CatalogRepository {
	return &catalogRepo{state: t.state, locked: true}
}
func (t *txRepos) Bookings() domain.BookingRepository {
	return &bookingRepo{state: t.state, locked: true}
}
func (t *txRepos) Payments() domain.PaymentRepository {
	return &paymentRepo{state: t.state, locked: true}
}
func (t *txRepos) Access() domain.AccessRepository {
	return &accessRepo{state: t.state, locked: true}
}
func (t *txRepos) AcquireAccountLock(_ context.Context, _ string) error {
	// Memory transactions hold the store mutex exclusively.
	return nil
}

func lockIfNeeded(mu *sync.Mutex, locked bool) func() {
	if locked || mu == nil {
		return func() {}
	}
	mu.Lock()
	return mu.Unlock
}

// --- Catalog ---

type catalogRepo struct {
	mu     *sync.Mutex
	state  *dataState
	locked bool
}

func (r *catalogRepo) StoreByID(_ context.Context, id string) (domain.Store, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.stores[id]
	if !ok {
		return domain.Store{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *catalogRepo) StoreByIdempotency(_ context.Context, key string) (domain.Store, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	if key == "" {
		return domain.Store{}, domain.ErrNotFound
	}
	for _, value := range r.state.stores {
		if value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.Store{}, domain.ErrNotFound
}
func (r *catalogRepo) InsertStore(_ context.Context, value domain.Store) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if value.IdempotencyKey != "" {
		for _, existing := range r.state.stores {
			if existing.IdempotencyKey == value.IdempotencyKey {
				return domain.ErrConflict
			}
		}
	}
	r.state.stores[value.ID] = value
	return nil
}
func (r *catalogRepo) UpdateStore(_ context.Context, value domain.Store) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.stores[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.stores[value.ID] = value
	return nil
}
func (r *catalogRepo) ListStores(_ context.Context, page domain.Page) ([]domain.Store, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Store, 0, len(r.state.stores))
	for _, value := range r.state.stores {
		items = append(items, value)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.After(items[j].CreatedAt) })
	return slicePage(items, page), nil
}

func (r *catalogRepo) CourseByID(_ context.Context, id string) (domain.Course, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.courses[id]
	if !ok {
		return domain.Course{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *catalogRepo) CourseByIdempotency(_ context.Context, key string) (domain.Course, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	if key == "" {
		return domain.Course{}, domain.ErrNotFound
	}
	for _, value := range r.state.courses {
		if value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.Course{}, domain.ErrNotFound
}
func (r *catalogRepo) InsertCourse(_ context.Context, value domain.Course) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if value.IdempotencyKey != "" {
		for _, existing := range r.state.courses {
			if existing.IdempotencyKey == value.IdempotencyKey {
				return domain.ErrConflict
			}
		}
	}
	r.state.courses[value.ID] = value
	return nil
}
func (r *catalogRepo) UpdateCourse(_ context.Context, value domain.Course) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.courses[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.courses[value.ID] = value
	return nil
}
func (r *catalogRepo) ListCourses(_ context.Context, page domain.Page) ([]domain.Course, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Course, 0, len(r.state.courses))
	for _, value := range r.state.courses {
		items = append(items, value)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Name < items[j].Name })
	return slicePage(items, page), nil
}

func (r *catalogRepo) SessionByID(_ context.Context, id string) (domain.ClassSession, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.sessions[id]
	if !ok {
		return domain.ClassSession{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *catalogRepo) SessionByIdempotency(_ context.Context, key string) (domain.ClassSession, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	if key == "" {
		return domain.ClassSession{}, domain.ErrNotFound
	}
	for _, value := range r.state.sessions {
		if value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.ClassSession{}, domain.ErrNotFound
}
func (r *catalogRepo) InsertSession(_ context.Context, value domain.ClassSession) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if value.IdempotencyKey != "" {
		for _, existing := range r.state.sessions {
			if existing.IdempotencyKey == value.IdempotencyKey {
				return domain.ErrConflict
			}
		}
	}
	r.state.sessions[value.ID] = value
	return nil
}
func (r *catalogRepo) UpdateSession(_ context.Context, value domain.ClassSession) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.sessions[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.sessions[value.ID] = value
	return nil
}
func (r *catalogRepo) ListSessions(_ context.Context, storeID string, from time.Time, page domain.Page) ([]domain.ClassSession, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.ClassSession, 0)
	for _, value := range r.state.sessions {
		if (storeID == "" || value.StoreID == storeID) && !value.StartsAt.Before(from) {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].StartsAt.Before(items[j].StartsAt) })
	return slicePage(items, page), nil
}
func (r *catalogRepo) ReserveCapacity(_ context.Context, sessionID string) error {
	defer lockIfNeeded(r.mu, r.locked)()
	session, ok := r.state.sessions[sessionID]
	if !ok {
		return domain.ErrNotFound
	}
	if session.CancelledAt != nil || session.BookedCount >= session.Capacity {
		return domain.ErrCapacity
	}
	session.BookedCount++
	r.state.sessions[sessionID] = session
	return nil
}
func (r *catalogRepo) ReleaseCapacity(_ context.Context, sessionID string) error {
	defer lockIfNeeded(r.mu, r.locked)()
	session, ok := r.state.sessions[sessionID]
	if ok && session.BookedCount > 0 {
		session.BookedCount--
		r.state.sessions[sessionID] = session
	}
	return nil
}
func (r *catalogRepo) SyncStoreNameInFutureSessions(_ context.Context, storeID, storeName string, now time.Time) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for id, session := range r.state.sessions {
		if session.StoreID == storeID && session.CancelledAt == nil && session.StartsAt.After(now) {
			session.StoreName = storeName
			r.state.sessions[id] = session
		}
	}
	return nil
}
func (r *catalogRepo) SyncCourseInFutureSessions(_ context.Context, courseID, courseName, coachName string, now time.Time) ([]string, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	ids := make([]string, 0)
	for id, session := range r.state.sessions {
		if session.CourseID == courseID && session.CancelledAt == nil && session.StartsAt.After(now) {
			session.CourseName = courseName
			session.CoachName = coachName
			r.state.sessions[id] = session
			ids = append(ids, id)
		}
	}
	return ids, nil
}

// --- Bookings ---

type bookingRepo struct {
	mu     *sync.Mutex
	state  *dataState
	locked bool
}

func (r *bookingRepo) BookingByID(_ context.Context, id string) (domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.bookings[id]
	if !ok {
		return domain.Booking{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *bookingRepo) BookingByIdempotency(_ context.Context, accountID, key string) (domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, value := range r.state.bookings {
		if value.AccountID == accountID && value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.Booking{}, domain.ErrNotFound
}
func (r *bookingRepo) InsertBooking(_ context.Context, value domain.Booking) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, existing := range r.state.bookings {
		if existing.AccountID == value.AccountID && existing.IdempotencyKey == value.IdempotencyKey {
			return domain.ErrConflict
		}
		if existing.AccountID == value.AccountID && existing.SessionID == value.SessionID && existing.Status == domain.BookingBooked {
			return domain.ErrConflict
		}
	}
	r.state.bookings[value.ID] = value
	return nil
}
func (r *bookingRepo) UpdateBooking(_ context.Context, value domain.Booking) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.bookings[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.bookings[value.ID] = value
	return nil
}
func (r *bookingRepo) ListBookingsByAccount(_ context.Context, accountID string, page domain.Page) ([]domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Booking, 0)
	for _, value := range r.state.bookings {
		if value.AccountID == accountID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.After(items[j].CreatedAt) })
	return slicePage(items, page), nil
}
func (r *bookingRepo) ListBookingsBySession(_ context.Context, sessionID string) ([]domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Booking, 0)
	for _, value := range r.state.bookings {
		if value.SessionID == sessionID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.Before(items[j].CreatedAt) })
	return items, nil
}
func (r *bookingRepo) ActiveBookingsByAccountStore(_ context.Context, accountID, storeID string) ([]domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Booking, 0)
	for _, value := range r.state.bookings {
		if value.AccountID == accountID && value.StoreID == storeID && value.Status == domain.BookingBooked {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].StartsAt.Before(items[j].StartsAt) })
	return items, nil
}
func (r *bookingRepo) FindOverlappingBooking(_ context.Context, accountID string, startsAt, endsAt time.Time) (domain.Booking, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, value := range r.state.bookings {
		if value.AccountID == accountID && value.Status == domain.BookingBooked && value.StartsAt.Before(endsAt) && startsAt.Before(value.EndsAt) {
			return value, nil
		}
	}
	return domain.Booking{}, domain.ErrNotFound
}
func (r *bookingRepo) SyncStoreNameInFutureBookings(_ context.Context, storeID, storeName string, now time.Time) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for id, booking := range r.state.bookings {
		if booking.StoreID == storeID && booking.Status == domain.BookingBooked && booking.StartsAt.After(now) {
			booking.StoreName = storeName
			r.state.bookings[id] = booking
		}
	}
	return nil
}
func (r *bookingRepo) SyncCourseInFutureBookings(_ context.Context, sessionIDs []string, courseName, coachName string, now time.Time) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if len(sessionIDs) == 0 {
		return nil
	}
	set := make(map[string]struct{}, len(sessionIDs))
	for _, id := range sessionIDs {
		set[id] = struct{}{}
	}
	for id, booking := range r.state.bookings {
		if _, ok := set[booking.SessionID]; ok && booking.Status == domain.BookingBooked && booking.StartsAt.After(now) {
			booking.CourseName = courseName
			booking.CoachName = coachName
			r.state.bookings[id] = booking
		}
	}
	return nil
}

// --- Payments ---

type paymentRepo struct {
	mu     *sync.Mutex
	state  *dataState
	locked bool
}

func (r *paymentRepo) ProductByID(_ context.Context, id string) (domain.Product, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.products[id]
	if !ok {
		return domain.Product{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *paymentRepo) ProductByIdempotency(_ context.Context, key string) (domain.Product, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	if key == "" {
		return domain.Product{}, domain.ErrNotFound
	}
	for _, value := range r.state.products {
		if value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.Product{}, domain.ErrNotFound
}
func (r *paymentRepo) InsertProduct(_ context.Context, value domain.Product) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if value.IdempotencyKey != "" {
		for _, existing := range r.state.products {
			if existing.IdempotencyKey == value.IdempotencyKey {
				return domain.ErrConflict
			}
		}
	}
	r.state.products[value.ID] = value
	return nil
}
func (r *paymentRepo) UpdateProduct(_ context.Context, value domain.Product) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.products[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.products[value.ID] = value
	return nil
}
func (r *paymentRepo) ListProducts(_ context.Context, storeID string) ([]domain.Product, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Product, 0)
	for _, value := range r.state.products {
		if storeID == "" || value.StoreID == storeID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Name < items[j].Name })
	return items, nil
}
func (r *paymentRepo) OrderByID(_ context.Context, id string) (domain.Order, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.orders[id]
	if !ok {
		return domain.Order{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *paymentRepo) OrderByIdempotency(_ context.Context, accountID, key string) (domain.Order, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, value := range r.state.orders {
		if value.AccountID == accountID && value.IdempotencyKey == key {
			return value, nil
		}
	}
	return domain.Order{}, domain.ErrNotFound
}
func (r *paymentRepo) InsertOrder(_ context.Context, value domain.Order) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, existing := range r.state.orders {
		if existing.AccountID == value.AccountID && existing.IdempotencyKey == value.IdempotencyKey {
			return domain.ErrConflict
		}
	}
	r.state.orders[value.ID] = value
	return nil
}
func (r *paymentRepo) UpdateOrder(_ context.Context, value domain.Order) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.orders[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.orders[value.ID] = value
	return nil
}
func (r *paymentRepo) SetOrderPaymentIntent(_ context.Context, orderID, provider, reference string) (domain.Order, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	order, ok := r.state.orders[orderID]
	if !ok {
		return domain.Order{}, domain.ErrNotFound
	}
	if order.Status != domain.OrderPending {
		return domain.Order{}, domain.ErrConflict
	}
	order.PaymentProvider = provider
	order.PaymentReference = reference
	r.state.orders[orderID] = order
	return order, nil
}
func (r *paymentRepo) ListOrdersByAccount(_ context.Context, accountID string, page domain.Page) ([]domain.Order, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Order, 0)
	for _, value := range r.state.orders {
		if value.AccountID == accountID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.After(items[j].CreatedAt) })
	return slicePage(items, page), nil
}
func (r *paymentRepo) ListOrders(_ context.Context, storeID string, status domain.OrderStatus, page domain.Page) ([]domain.Order, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Order, 0)
	for _, value := range r.state.orders {
		if (storeID == "" || value.StoreID == storeID) && (status == "" || value.Status == status) {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.After(items[j].CreatedAt) })
	return slicePage(items, page), nil
}
func (r *paymentRepo) CardByAccountStore(_ context.Context, accountID, storeID string) (domain.Card, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, value := range r.state.cards {
		if value.AccountID == accountID && value.StoreID == storeID {
			return value, nil
		}
	}
	return domain.Card{}, domain.ErrNotFound
}
func (r *paymentRepo) InsertCard(_ context.Context, value domain.Card) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for _, existing := range r.state.cards {
		if existing.AccountID == value.AccountID && existing.StoreID == value.StoreID {
			return domain.ErrConflict
		}
	}
	r.state.cards[value.ID] = value
	return nil
}
func (r *paymentRepo) UpdateCard(_ context.Context, value domain.Card) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.cards[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.cards[value.ID] = value
	return nil
}
func (r *paymentRepo) ListCardsByAccount(_ context.Context, accountID string) ([]domain.Card, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.Card, 0)
	for _, value := range r.state.cards {
		if value.AccountID == accountID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].ExpiresAt.After(items[j].ExpiresAt) })
	return items, nil
}
func (r *paymentRepo) SyncStoreNameInProductsAndCards(_ context.Context, storeID, storeName string) error {
	defer lockIfNeeded(r.mu, r.locked)()
	for id, product := range r.state.products {
		if product.StoreID == storeID {
			product.StoreName = storeName
			r.state.products[id] = product
		}
	}
	for id, card := range r.state.cards {
		if card.StoreID == storeID {
			card.StoreName = storeName
			r.state.cards[id] = card
		}
	}
	return nil
}

// --- Access ---

type accessRepo struct {
	mu     *sync.Mutex
	state  *dataState
	locked bool
}

func (r *accessRepo) InsertPass(_ context.Context, value domain.Pass) error {
	defer lockIfNeeded(r.mu, r.locked)()
	r.state.passes[value.ID] = value
	return nil
}
func (r *accessRepo) PassByID(_ context.Context, id string) (domain.Pass, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	value, ok := r.state.passes[id]
	if !ok {
		return domain.Pass{}, domain.ErrNotFound
	}
	return value, nil
}
func (r *accessRepo) UpdatePass(_ context.Context, value domain.Pass) error {
	defer lockIfNeeded(r.mu, r.locked)()
	if _, ok := r.state.passes[value.ID]; !ok {
		return domain.ErrNotFound
	}
	r.state.passes[value.ID] = value
	return nil
}
func (r *accessRepo) InsertAccessRecord(_ context.Context, value domain.AccessRecord) error {
	defer lockIfNeeded(r.mu, r.locked)()
	r.state.records = append(r.state.records, value)
	return nil
}
func (r *accessRepo) ListAccessRecords(_ context.Context, storeID string, page domain.Page) ([]domain.AccessRecord, error) {
	defer lockIfNeeded(r.mu, r.locked)()
	items := make([]domain.AccessRecord, 0)
	for _, value := range r.state.records {
		if storeID == "" || value.StoreID == storeID {
			items = append(items, value)
		}
	}
	sort.Slice(items, func(i, j int) bool { return items[i].VerifiedAt.After(items[j].VerifiedAt) })
	return slicePage(items, page), nil
}

func slicePage[T any](items []T, page domain.Page) []T {
	if page.Offset >= len(items) {
		return []T{}
	}
	limit := page.Limit
	if limit <= 0 {
		limit = len(items)
	}
	end := min(page.Offset+limit, len(items))
	return append([]T(nil), items[page.Offset:end]...)
}
