package lefit

import (
	"context"
	"sort"
	"sync"
	"time"
)

type MemoryStore struct {
	mu   sync.RWMutex
	data *memoryData
}

type memoryData struct {
	stores   map[string]Store
	courses  map[string]Course
	sessions map[string]ClassSession
	bookings map[string]Booking
	products map[string]Product
	orders   map[string]Order
	cards    map[string]Card
	passes   map[string]Pass
	records  map[string]AccessRecord
}

type memoryRepository struct{ data *memoryData }

func NewMemoryStore() *MemoryStore { return &MemoryStore{data: newMemoryData()} }

func newMemoryData() *memoryData {
	return &memoryData{
		stores: map[string]Store{}, courses: map[string]Course{}, sessions: map[string]ClassSession{},
		bookings: map[string]Booking{}, products: map[string]Product{}, orders: map[string]Order{},
		cards: map[string]Card{}, passes: map[string]Pass{}, records: map[string]AccessRecord{},
	}
}

func (m *MemoryStore) View(_ context.Context, use func(Repository) error) error {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return use(&memoryRepository{data: m.data})
}

func (m *MemoryStore) Transaction(_ context.Context, use func(Repository) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	working := m.data.clone()
	if err := use(&memoryRepository{data: working}); err != nil {
		return err
	}
	m.data = working
	return nil
}

func (d *memoryData) clone() *memoryData {
	clone := newMemoryData()
	for id, value := range d.stores {
		clone.stores[id] = value
	}
	for id, value := range d.courses {
		clone.courses[id] = value
	}
	for id, value := range d.sessions {
		clone.sessions[id] = value
	}
	for id, value := range d.bookings {
		clone.bookings[id] = value
	}
	for id, value := range d.products {
		clone.products[id] = value
	}
	for id, value := range d.orders {
		clone.orders[id] = value
	}
	for id, value := range d.cards {
		clone.cards[id] = value
	}
	for id, value := range d.passes {
		clone.passes[id] = value
	}
	for id, value := range d.records {
		clone.records[id] = value
	}
	return clone
}

func (r *memoryRepository) StoreByID(id string) (Store, error) {
	value, ok := r.data.stores[id]
	if !ok {
		return Store{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) InsertStore(value Store) error {
	if _, exists := r.data.stores[value.ID]; exists {
		return ErrConflict
	}
	r.data.stores[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateStore(value Store) error {
	if _, exists := r.data.stores[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.stores[value.ID] = value
	return nil
}
func (r *memoryRepository) ListStores(page Page) ([]Store, error) {
	values := make([]Store, 0, len(r.data.stores))
	for _, value := range r.data.stores {
		values = append(values, value)
	}
	sort.Slice(values, func(i, j int) bool { return values[i].CreatedAt.After(values[j].CreatedAt) })
	return paginate(values, page), nil
}
func (r *memoryRepository) CourseByID(id string) (Course, error) {
	value, ok := r.data.courses[id]
	if !ok {
		return Course{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) InsertCourse(value Course) error {
	if _, exists := r.data.courses[value.ID]; exists {
		return ErrConflict
	}
	r.data.courses[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateCourse(value Course) error {
	if _, exists := r.data.courses[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.courses[value.ID] = value
	return nil
}
func (r *memoryRepository) ListCourses(page Page) ([]Course, error) {
	values := make([]Course, 0, len(r.data.courses))
	for _, value := range r.data.courses {
		values = append(values, value)
	}
	sort.Slice(values, func(i, j int) bool { return values[i].Name < values[j].Name })
	return paginate(values, page), nil
}
func (r *memoryRepository) SessionByID(id string) (ClassSession, error) {
	value, ok := r.data.sessions[id]
	if !ok {
		return ClassSession{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) InsertSession(value ClassSession) error {
	if _, exists := r.data.sessions[value.ID]; exists {
		return ErrConflict
	}
	r.data.sessions[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateSession(value ClassSession) error {
	if _, exists := r.data.sessions[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.sessions[value.ID] = value
	return nil
}
func (r *memoryRepository) ListSessions(storeID string, from time.Time, page Page) ([]ClassSession, error) {
	values := make([]ClassSession, 0)
	for _, value := range r.data.sessions {
		if (storeID == "" || value.StoreID == storeID) && !value.StartsAt.Before(from) {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].StartsAt.Before(values[j].StartsAt) })
	return paginate(values, page), nil
}
func (r *memoryRepository) ReserveCapacity(id string) error {
	value, ok := r.data.sessions[id]
	if !ok {
		return ErrNotFound
	}
	if value.CancelledAt != nil {
		return ErrConflict
	}
	if value.BookedCount >= value.Capacity {
		return ErrCapacity
	}
	value.BookedCount++
	r.data.sessions[id] = value
	return nil
}
func (r *memoryRepository) ReleaseCapacity(id string) error {
	value, ok := r.data.sessions[id]
	if !ok {
		return ErrNotFound
	}
	if value.BookedCount > 0 {
		value.BookedCount--
		r.data.sessions[id] = value
	}
	return nil
}
func (r *memoryRepository) BookingByID(id string) (Booking, error) {
	value, ok := r.data.bookings[id]
	if !ok {
		return Booking{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) BookingByIdempotency(accountID, key string) (Booking, error) {
	for _, value := range r.data.bookings {
		if value.AccountID == accountID && value.IdempotencyKey == key {
			return value, nil
		}
	}
	return Booking{}, ErrNotFound
}
func (r *memoryRepository) InsertBooking(value Booking) error {
	if _, exists := r.data.bookings[value.ID]; exists {
		return ErrConflict
	}
	for _, existing := range r.data.bookings {
		if existing.AccountID == value.AccountID && existing.IdempotencyKey == value.IdempotencyKey {
			return ErrConflict
		}
		if existing.AccountID == value.AccountID && existing.SessionID == value.SessionID && existing.Status == BookingBooked && value.Status == BookingBooked {
			return ErrConflict
		}
	}
	r.data.bookings[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateBooking(value Booking) error {
	if _, exists := r.data.bookings[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.bookings[value.ID] = value
	return nil
}
func (r *memoryRepository) ListBookingsByAccount(accountID string, page Page) ([]Booking, error) {
	values := make([]Booking, 0)
	for _, value := range r.data.bookings {
		if value.AccountID == accountID {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].CreatedAt.After(values[j].CreatedAt) })
	return paginate(values, page), nil
}
func (r *memoryRepository) ListBookingsBySession(sessionID string) ([]Booking, error) {
	values := make([]Booking, 0)
	for _, value := range r.data.bookings {
		if value.SessionID == sessionID {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].CreatedAt.Before(values[j].CreatedAt) })
	return values, nil
}
func (r *memoryRepository) ActiveBookingsByAccountStore(accountID, storeID string) ([]Booking, error) {
	values := make([]Booking, 0)
	for _, value := range r.data.bookings {
		if value.AccountID == accountID && value.StoreID == storeID && value.Status == BookingBooked {
			values = append(values, value)
		}
	}
	return values, nil
}
func (r *memoryRepository) ProductByID(id string) (Product, error) {
	value, ok := r.data.products[id]
	if !ok {
		return Product{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) InsertProduct(value Product) error {
	if _, exists := r.data.products[value.ID]; exists {
		return ErrConflict
	}
	r.data.products[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateProduct(value Product) error {
	if _, exists := r.data.products[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.products[value.ID] = value
	return nil
}
func (r *memoryRepository) ListProducts(storeID string) ([]Product, error) {
	values := make([]Product, 0)
	for _, value := range r.data.products {
		if storeID == "" || value.StoreID == storeID {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].Name < values[j].Name })
	return values, nil
}
func (r *memoryRepository) OrderByID(id string) (Order, error) {
	value, ok := r.data.orders[id]
	if !ok {
		return Order{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) OrderByIdempotency(accountID, key string) (Order, error) {
	for _, value := range r.data.orders {
		if value.AccountID == accountID && value.IdempotencyKey == key {
			return value, nil
		}
	}
	return Order{}, ErrNotFound
}
func (r *memoryRepository) InsertOrder(value Order) error {
	if _, exists := r.data.orders[value.ID]; exists {
		return ErrConflict
	}
	for _, existing := range r.data.orders {
		if existing.AccountID == value.AccountID && existing.IdempotencyKey == value.IdempotencyKey {
			return ErrConflict
		}
	}
	r.data.orders[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateOrder(value Order) error {
	if _, exists := r.data.orders[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.orders[value.ID] = value
	return nil
}
func (r *memoryRepository) ListOrdersByAccount(accountID string) ([]Order, error) {
	values := make([]Order, 0)
	for _, value := range r.data.orders {
		if value.AccountID == accountID {
			values = append(values, value)
		}
	}
	sortOrders(values)
	return values, nil
}
func (r *memoryRepository) ListOrders(storeID string, status OrderStatus) ([]Order, error) {
	values := make([]Order, 0)
	for _, value := range r.data.orders {
		if (storeID == "" || value.StoreID == storeID) && (status == "" || value.Status == status) {
			values = append(values, value)
		}
	}
	sortOrders(values)
	return values, nil
}
func (r *memoryRepository) CardByAccountStore(accountID, storeID string) (Card, error) {
	for _, value := range r.data.cards {
		if value.AccountID == accountID && value.StoreID == storeID {
			return value, nil
		}
	}
	return Card{}, ErrNotFound
}
func (r *memoryRepository) InsertCard(value Card) error {
	if _, exists := r.data.cards[value.ID]; exists {
		return ErrConflict
	}
	for _, existing := range r.data.cards {
		if existing.AccountID == value.AccountID && existing.StoreID == value.StoreID {
			return ErrConflict
		}
	}
	r.data.cards[value.ID] = value
	return nil
}
func (r *memoryRepository) UpdateCard(value Card) error {
	if _, exists := r.data.cards[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.cards[value.ID] = value
	return nil
}
func (r *memoryRepository) ListCardsByAccount(accountID string) ([]Card, error) {
	values := make([]Card, 0)
	for _, value := range r.data.cards {
		if value.AccountID == accountID {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].ExpiresAt.After(values[j].ExpiresAt) })
	return values, nil
}
func (r *memoryRepository) InsertPass(value Pass) error {
	if _, exists := r.data.passes[value.ID]; exists {
		return ErrConflict
	}
	r.data.passes[value.ID] = value
	return nil
}
func (r *memoryRepository) PassByID(id string) (Pass, error) {
	value, ok := r.data.passes[id]
	if !ok {
		return Pass{}, ErrNotFound
	}
	return value, nil
}
func (r *memoryRepository) UpdatePass(value Pass) error {
	if _, exists := r.data.passes[value.ID]; !exists {
		return ErrNotFound
	}
	r.data.passes[value.ID] = value
	return nil
}
func (r *memoryRepository) InsertAccessRecord(value AccessRecord) error {
	if _, exists := r.data.records[value.ID]; exists {
		return ErrConflict
	}
	r.data.records[value.ID] = value
	return nil
}
func (r *memoryRepository) ListAccessRecords(storeID string, page Page) ([]AccessRecord, error) {
	values := make([]AccessRecord, 0)
	for _, value := range r.data.records {
		if storeID == "" || value.StoreID == storeID {
			values = append(values, value)
		}
	}
	sort.Slice(values, func(i, j int) bool { return values[i].VerifiedAt.After(values[j].VerifiedAt) })
	return paginate(values, page), nil
}

func paginate[T any](values []T, page Page) []T {
	if page.Offset >= len(values) {
		return []T{}
	}
	if page.Limit <= 0 {
		page.Limit = 50
	}
	end := min(page.Offset+page.Limit, len(values))
	return append([]T(nil), values[page.Offset:end]...)
}
func sortOrders(values []Order) {
	sort.Slice(values, func(i, j int) bool { return values[i].CreatedAt.After(values[j].CreatedAt) })
}
