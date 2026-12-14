package mongorepo

import (
	"context"
	"errors"
	"time"

	"app/services/lefit/internal/domain"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Store struct {
	db *mongo.Database
}

func NewStore(db *mongo.Database) *Store { return &Store{db: db} }

func (s *Store) Catalog() domain.CatalogRepository  { return &catalogRepo{db: s.db} }
func (s *Store) Bookings() domain.BookingRepository { return &bookingRepo{db: s.db} }
func (s *Store) Payments() domain.PaymentRepository { return &paymentRepo{db: s.db} }
func (s *Store) Access() domain.AccessRepository    { return &accessRepo{db: s.db} }

func (s *Store) EnsureAccountLock(ctx context.Context, accountID string) error {
	_, err := s.db.Collection("lefit_booking_locks").UpdateOne(
		ctx,
		bson.M{"_id": accountID},
		bson.M{"$setOnInsert": bson.M{"seq": int64(0), "updatedAt": time.Now().UTC()}},
		options.UpdateOne().SetUpsert(true),
	)
	if mongo.IsDuplicateKeyError(err) {
		return nil
	}
	return err
}

func (s *Store) AcquireAccountLock(ctx context.Context, accountID string) error {
	result, err := s.db.Collection("lefit_booking_locks").UpdateOne(
		ctx,
		bson.M{"_id": accountID},
		bson.M{"$inc": bson.M{"seq": int64(1)}, "$set": bson.M{"updatedAt": time.Now().UTC()}},
	)
	if err != nil {
		return err
	}
	if result.MatchedCount == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) Transaction(ctx context.Context, fn func(context.Context, domain.Repositories) error) error {
	session, err := s.db.Client().StartSession()
	if err != nil {
		return err
	}
	defer session.EndSession(ctx)
	_, err = session.WithTransaction(ctx, func(sessionCtx context.Context) (any, error) {
		return nil, fn(sessionCtx, s)
	})
	return err
}

func (s *Store) EnsureIndexes(ctx context.Context) error {
	uniqueIdempotency := options.Index().SetUnique(true).SetPartialFilterExpression(bson.M{"idempotencyKey": bson.M{"$type": "string", "$gt": ""}})
	specs := map[string][]mongo.IndexModel{
		"lefit_stores":  {{Keys: bson.D{{Key: "idempotencyKey", Value: 1}}, Options: uniqueIdempotency}},
		"lefit_courses": {{Keys: bson.D{{Key: "idempotencyKey", Value: 1}}, Options: uniqueIdempotency}},
		"lefit_products": {
			{Keys: bson.D{{Key: "idempotencyKey", Value: 1}}, Options: uniqueIdempotency},
			{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "name", Value: 1}}},
		},
		"lefit_sessions": {
			{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "startsAt", Value: 1}}},
			{Keys: bson.D{{Key: "courseId", Value: 1}, {Key: "startsAt", Value: 1}}},
			{Keys: bson.D{{Key: "idempotencyKey", Value: 1}}, Options: uniqueIdempotency},
		},
		"lefit_bookings": {
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "idempotencyKey", Value: 1}}, Options: options.Index().SetUnique(true)},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "sessionId", Value: 1}}, Options: options.Index().SetUnique(true).SetPartialFilterExpression(bson.M{"status": string(domain.BookingBooked)})},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "status", Value: 1}, {Key: "startsAt", Value: 1}, {Key: "endsAt", Value: 1}}},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "createdAt", Value: -1}}},
			{Keys: bson.D{{Key: "sessionId", Value: 1}, {Key: "createdAt", Value: 1}}},
		},
		"lefit_orders": {
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "idempotencyKey", Value: 1}}, Options: options.Index().SetUnique(true)},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "createdAt", Value: -1}}},
			{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "createdAt", Value: -1}}},
			{Keys: bson.D{{Key: "createdAt", Value: -1}}},
		},
		"lefit_cards": {{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "storeId", Value: 1}}, Options: options.Index().SetUnique(true)}},
		"lefit_passes": {
			{Keys: bson.D{{Key: "tokenHash", Value: 1}}, Options: options.Index().SetUnique(true)},
			{Keys: bson.D{{Key: "expiresAt", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(86400)},
		},
		"lefit_access_records": {
			{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "verifiedAt", Value: -1}}},
			{Keys: bson.D{{Key: "verifiedAt", Value: -1}}},
		},
	}
	for collection, models := range specs {
		if _, err := s.db.Collection(collection).Indexes().CreateMany(ctx, models); err != nil {
			return err
		}
	}
	// Pre-create collection used for per-account booking serialization inside transactions.
	_ = s.db.CreateCollection(ctx, "lefit_booking_locks")
	_, err := s.db.Collection("_schema_meta").UpdateOne(ctx, bson.M{"_id": "lefit"}, bson.M{"$setOnInsert": bson.M{"version": 2, "createdAt": time.Now().UTC()}}, options.UpdateOne().SetUpsert(true))
	return err
}

// --- Catalog ---

type catalogRepo struct{ db *mongo.Database }

func (r *catalogRepo) StoreByID(ctx context.Context, id string) (domain.Store, error) {
	return mongoGet[domain.Store](ctx, r.db, "lefit_stores", id)
}
func (r *catalogRepo) StoreByIdempotency(ctx context.Context, key string) (domain.Store, error) {
	return mongoFindOne[domain.Store](ctx, r.db, "lefit_stores", bson.M{"idempotencyKey": key})
}
func (r *catalogRepo) InsertStore(ctx context.Context, value domain.Store) error {
	return mongoInsert(ctx, r.db, "lefit_stores", value)
}
func (r *catalogRepo) UpdateStore(ctx context.Context, value domain.Store) error {
	return mongoUpdate(ctx, r.db, "lefit_stores", value.ID, value)
}
func (r *catalogRepo) ListStores(ctx context.Context, page domain.Page) ([]domain.Store, error) {
	return mongoList[domain.Store](ctx, r.db, "lefit_stores", bson.M{}, bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}, page)
}
func (r *catalogRepo) CourseByID(ctx context.Context, id string) (domain.Course, error) {
	return mongoGet[domain.Course](ctx, r.db, "lefit_courses", id)
}
func (r *catalogRepo) CourseByIdempotency(ctx context.Context, key string) (domain.Course, error) {
	return mongoFindOne[domain.Course](ctx, r.db, "lefit_courses", bson.M{"idempotencyKey": key})
}
func (r *catalogRepo) InsertCourse(ctx context.Context, value domain.Course) error {
	return mongoInsert(ctx, r.db, "lefit_courses", value)
}
func (r *catalogRepo) UpdateCourse(ctx context.Context, value domain.Course) error {
	return mongoUpdate(ctx, r.db, "lefit_courses", value.ID, value)
}
func (r *catalogRepo) ListCourses(ctx context.Context, page domain.Page) ([]domain.Course, error) {
	return mongoList[domain.Course](ctx, r.db, "lefit_courses", bson.M{}, bson.D{{Key: "name", Value: 1}, {Key: "_id", Value: 1}}, page)
}
func (r *catalogRepo) SessionByID(ctx context.Context, id string) (domain.ClassSession, error) {
	return mongoGet[domain.ClassSession](ctx, r.db, "lefit_sessions", id)
}
func (r *catalogRepo) SessionByIdempotency(ctx context.Context, key string) (domain.ClassSession, error) {
	return mongoFindOne[domain.ClassSession](ctx, r.db, "lefit_sessions", bson.M{"idempotencyKey": key})
}
func (r *catalogRepo) InsertSession(ctx context.Context, value domain.ClassSession) error {
	return mongoInsert(ctx, r.db, "lefit_sessions", value)
}
func (r *catalogRepo) UpdateSession(ctx context.Context, value domain.ClassSession) error {
	return mongoUpdate(ctx, r.db, "lefit_sessions", value.ID, value)
}
func (r *catalogRepo) ListSessions(ctx context.Context, storeID string, from time.Time, page domain.Page) ([]domain.ClassSession, error) {
	filter := bson.M{"startsAt": bson.M{"$gte": from}}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoList[domain.ClassSession](ctx, r.db, "lefit_sessions", filter, bson.D{{Key: "startsAt", Value: 1}, {Key: "_id", Value: 1}}, page)
}
func (r *catalogRepo) ReserveCapacity(ctx context.Context, sessionID string) error {
	result, err := r.db.Collection("lefit_sessions").UpdateOne(ctx, bson.M{
		"_id":         sessionID,
		"cancelledAt": bson.M{"$exists": false},
		"$expr":       bson.M{"$lt": []any{"$bookedCount", "$capacity"}},
	}, bson.M{"$inc": bson.M{"bookedCount": 1}})
	if err != nil {
		return err
	}
	if result.MatchedCount == 0 {
		return domain.ErrCapacity
	}
	return nil
}
func (r *catalogRepo) ReleaseCapacity(ctx context.Context, sessionID string) error {
	_, err := r.db.Collection("lefit_sessions").UpdateOne(ctx, bson.M{
		"_id":         sessionID,
		"bookedCount": bson.M{"$gt": 0},
	}, bson.M{"$inc": bson.M{"bookedCount": -1}})
	return err
}
func (r *catalogRepo) SyncStoreNameInFutureSessions(ctx context.Context, storeID, storeName string, now time.Time) error {
	_, err := r.db.Collection("lefit_sessions").UpdateMany(ctx, bson.M{
		"storeId":     storeID,
		"cancelledAt": bson.M{"$exists": false},
		"startsAt":    bson.M{"$gt": now},
	}, bson.M{"$set": bson.M{"storeName": storeName}})
	return err
}
func (r *catalogRepo) SyncCourseInFutureSessions(ctx context.Context, courseID, courseName, coachName string, now time.Time) ([]string, error) {
	filter := bson.M{
		"courseId":    courseID,
		"cancelledAt": bson.M{"$exists": false},
		"startsAt":    bson.M{"$gt": now},
	}
	sessions, err := mongoFindAll[domain.ClassSession](ctx, r.db, "lefit_sessions", filter, bson.D{{Key: "startsAt", Value: 1}, {Key: "_id", Value: 1}})
	if err != nil {
		return nil, err
	}
	if len(sessions) == 0 {
		return nil, nil
	}
	if _, err := r.db.Collection("lefit_sessions").UpdateMany(ctx, filter, bson.M{
		"$set": bson.M{"courseName": courseName, "coachName": coachName},
	}); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(sessions))
	for _, s := range sessions {
		ids = append(ids, s.ID)
	}
	return ids, nil
}

// --- Bookings ---

type bookingRepo struct{ db *mongo.Database }

func (r *bookingRepo) BookingByID(ctx context.Context, id string) (domain.Booking, error) {
	return mongoGet[domain.Booking](ctx, r.db, "lefit_bookings", id)
}
func (r *bookingRepo) BookingByIdempotency(ctx context.Context, accountID, key string) (domain.Booking, error) {
	return mongoFindOne[domain.Booking](ctx, r.db, "lefit_bookings", bson.M{"accountId": accountID, "idempotencyKey": key})
}
func (r *bookingRepo) InsertBooking(ctx context.Context, value domain.Booking) error {
	return mongoInsert(ctx, r.db, "lefit_bookings", value)
}
func (r *bookingRepo) UpdateBooking(ctx context.Context, value domain.Booking) error {
	return mongoUpdate(ctx, r.db, "lefit_bookings", value.ID, value)
}
func (r *bookingRepo) ListBookingsByAccount(ctx context.Context, accountID string, page domain.Page) ([]domain.Booking, error) {
	return mongoList[domain.Booking](ctx, r.db, "lefit_bookings", bson.M{"accountId": accountID}, bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}, page)
}
func (r *bookingRepo) ListBookingsBySession(ctx context.Context, sessionID string) ([]domain.Booking, error) {
	return mongoFindAll[domain.Booking](ctx, r.db, "lefit_bookings", bson.M{"sessionId": sessionID}, bson.D{{Key: "createdAt", Value: 1}, {Key: "_id", Value: 1}})
}
func (r *bookingRepo) ActiveBookingsByAccountStore(ctx context.Context, accountID, storeID string) ([]domain.Booking, error) {
	return mongoFindAll[domain.Booking](ctx, r.db, "lefit_bookings", bson.M{"accountId": accountID, "storeId": storeID, "status": domain.BookingBooked}, bson.D{{Key: "startsAt", Value: 1}, {Key: "_id", Value: 1}})
}
func (r *bookingRepo) FindOverlappingBooking(ctx context.Context, accountID string, startsAt, endsAt time.Time) (domain.Booking, error) {
	return mongoFindOne[domain.Booking](ctx, r.db, "lefit_bookings", bson.M{
		"accountId": accountID,
		"status":    domain.BookingBooked,
		"startsAt":  bson.M{"$lt": endsAt},
		"endsAt":    bson.M{"$gt": startsAt},
	})
}
func (r *bookingRepo) SyncStoreNameInFutureBookings(ctx context.Context, storeID, storeName string, now time.Time) error {
	_, err := r.db.Collection("lefit_bookings").UpdateMany(ctx, bson.M{
		"storeId":  storeID,
		"status":   domain.BookingBooked,
		"startsAt": bson.M{"$gt": now},
	}, bson.M{"$set": bson.M{"storeName": storeName}})
	return err
}
func (r *bookingRepo) SyncCourseInFutureBookings(ctx context.Context, sessionIDs []string, courseName, coachName string, now time.Time) error {
	if len(sessionIDs) == 0 {
		return nil
	}
	_, err := r.db.Collection("lefit_bookings").UpdateMany(ctx, bson.M{
		"sessionId": bson.M{"$in": sessionIDs},
		"status":    domain.BookingBooked,
		"startsAt":  bson.M{"$gt": now},
	}, bson.M{"$set": bson.M{"courseName": courseName, "coachName": coachName}})
	return err
}

// --- Payments ---

type paymentRepo struct{ db *mongo.Database }

func (r *paymentRepo) ProductByID(ctx context.Context, id string) (domain.Product, error) {
	return mongoGet[domain.Product](ctx, r.db, "lefit_products", id)
}
func (r *paymentRepo) ProductByIdempotency(ctx context.Context, key string) (domain.Product, error) {
	return mongoFindOne[domain.Product](ctx, r.db, "lefit_products", bson.M{"idempotencyKey": key})
}
func (r *paymentRepo) InsertProduct(ctx context.Context, value domain.Product) error {
	return mongoInsert(ctx, r.db, "lefit_products", value)
}
func (r *paymentRepo) UpdateProduct(ctx context.Context, value domain.Product) error {
	return mongoUpdate(ctx, r.db, "lefit_products", value.ID, value)
}
func (r *paymentRepo) ListProducts(ctx context.Context, storeID string) ([]domain.Product, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoFindAll[domain.Product](ctx, r.db, "lefit_products", filter, bson.D{{Key: "name", Value: 1}, {Key: "_id", Value: 1}})
}
func (r *paymentRepo) OrderByID(ctx context.Context, id string) (domain.Order, error) {
	return mongoGet[domain.Order](ctx, r.db, "lefit_orders", id)
}
func (r *paymentRepo) OrderByIdempotency(ctx context.Context, accountID, key string) (domain.Order, error) {
	return mongoFindOne[domain.Order](ctx, r.db, "lefit_orders", bson.M{"accountId": accountID, "idempotencyKey": key})
}
func (r *paymentRepo) InsertOrder(ctx context.Context, value domain.Order) error {
	return mongoInsert(ctx, r.db, "lefit_orders", value)
}
func (r *paymentRepo) UpdateOrder(ctx context.Context, value domain.Order) error {
	return mongoUpdate(ctx, r.db, "lefit_orders", value.ID, value)
}
func (r *paymentRepo) SetOrderPaymentIntent(ctx context.Context, orderID, provider, reference string) (domain.Order, error) {
	var updated domain.Order
	err := r.db.Collection("lefit_orders").FindOneAndUpdate(
		ctx,
		bson.M{"_id": orderID, "status": domain.OrderPending},
		bson.M{"$set": bson.M{"paymentProvider": provider, "paymentReference": reference}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updated)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return domain.Order{}, domain.ErrConflict
	}
	return updated, err
}
func (r *paymentRepo) ListOrdersByAccount(ctx context.Context, accountID string, page domain.Page) ([]domain.Order, error) {
	return mongoList[domain.Order](ctx, r.db, "lefit_orders", bson.M{"accountId": accountID}, bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}, page)
}
func (r *paymentRepo) ListOrders(ctx context.Context, storeID string, status domain.OrderStatus, page domain.Page) ([]domain.Order, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	if status != "" {
		filter["status"] = status
	}
	return mongoList[domain.Order](ctx, r.db, "lefit_orders", filter, bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}, page)
}
func (r *paymentRepo) CardByAccountStore(ctx context.Context, accountID, storeID string) (domain.Card, error) {
	return mongoFindOne[domain.Card](ctx, r.db, "lefit_cards", bson.M{"accountId": accountID, "storeId": storeID})
}
func (r *paymentRepo) InsertCard(ctx context.Context, value domain.Card) error {
	return mongoInsert(ctx, r.db, "lefit_cards", value)
}
func (r *paymentRepo) UpdateCard(ctx context.Context, value domain.Card) error {
	return mongoUpdate(ctx, r.db, "lefit_cards", value.ID, value)
}
func (r *paymentRepo) ListCardsByAccount(ctx context.Context, accountID string) ([]domain.Card, error) {
	return mongoFindAll[domain.Card](ctx, r.db, "lefit_cards", bson.M{"accountId": accountID}, bson.D{{Key: "expiresAt", Value: -1}, {Key: "_id", Value: -1}})
}
func (r *paymentRepo) SyncStoreNameInProductsAndCards(ctx context.Context, storeID, storeName string) error {
	if _, err := r.db.Collection("lefit_products").UpdateMany(ctx, bson.M{"storeId": storeID}, bson.M{"$set": bson.M{"storeName": storeName}}); err != nil {
		return err
	}
	_, err := r.db.Collection("lefit_cards").UpdateMany(ctx, bson.M{"storeId": storeID}, bson.M{"$set": bson.M{"storeName": storeName}})
	return err
}

// --- Access ---

type accessRepo struct{ db *mongo.Database }

func (r *accessRepo) InsertPass(ctx context.Context, value domain.Pass) error {
	return mongoInsert(ctx, r.db, "lefit_passes", value)
}
func (r *accessRepo) PassByID(ctx context.Context, id string) (domain.Pass, error) {
	return mongoGet[domain.Pass](ctx, r.db, "lefit_passes", id)
}
func (r *accessRepo) UpdatePass(ctx context.Context, value domain.Pass) error {
	return mongoUpdate(ctx, r.db, "lefit_passes", value.ID, value)
}
func (r *accessRepo) InsertAccessRecord(ctx context.Context, value domain.AccessRecord) error {
	return mongoInsert(ctx, r.db, "lefit_access_records", value)
}
func (r *accessRepo) ListAccessRecords(ctx context.Context, storeID string, page domain.Page) ([]domain.AccessRecord, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoList[domain.AccessRecord](ctx, r.db, "lefit_access_records", filter, bson.D{{Key: "verifiedAt", Value: -1}, {Key: "_id", Value: -1}}, page)
}

// --- Helpers ---

func mongoGet[T any](ctx context.Context, db *mongo.Database, collection, id string) (T, error) {
	return mongoFindOne[T](ctx, db, collection, bson.M{"_id": id})
}
func mongoFindOne[T any](ctx context.Context, db *mongo.Database, collection string, filter bson.M) (T, error) {
	var value T
	err := db.Collection(collection).FindOne(ctx, filter).Decode(&value)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return value, domain.ErrNotFound
	}
	return value, err
}
func mongoInsert(ctx context.Context, db *mongo.Database, collection string, value any) error {
	_, err := db.Collection(collection).InsertOne(ctx, value)
	if mongo.IsDuplicateKeyError(err) {
		return domain.ErrConflict
	}
	return err
}
func mongoUpdate(ctx context.Context, db *mongo.Database, collection, id string, value any) error {
	result, err := db.Collection(collection).ReplaceOne(ctx, bson.M{"_id": id}, value)
	if mongo.IsDuplicateKeyError(err) {
		return domain.ErrConflict
	}
	if err == nil && result.MatchedCount == 0 {
		return domain.ErrNotFound
	}
	return err
}
func mongoList[T any](ctx context.Context, db *mongo.Database, collection string, filter bson.M, sort bson.D, page domain.Page) ([]T, error) {
	if page.Limit <= 0 {
		page.Limit = 50
	}
	cursor, err := db.Collection(collection).Find(ctx, filter, options.Find().SetSort(sort).SetSkip(int64(page.Offset)).SetLimit(int64(page.Limit)))
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)
	values := make([]T, 0)
	err = cursor.All(ctx, &values)
	return values, err
}
func mongoFindAll[T any](ctx context.Context, db *mongo.Database, collection string, filter bson.M, sort bson.D) ([]T, error) {
	cursor, err := db.Collection(collection).Find(ctx, filter, options.Find().SetSort(sort))
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)
	values := make([]T, 0)
	err = cursor.All(ctx, &values)
	return values, err
}
