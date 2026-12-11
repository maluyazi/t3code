package lefit

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type MongoStore struct{ db *mongo.Database }

func NewMongoStore(db *mongo.Database) *MongoStore { return &MongoStore{db: db} }

func (m *MongoStore) View(ctx context.Context, use func(Repository) error) error {
	return use(&mongoRepository{ctx: ctx, db: m.db})
}
func (m *MongoStore) Transaction(ctx context.Context, use func(Repository) error) error {
	session, err := m.db.Client().StartSession()
	if err != nil {
		return err
	}
	defer session.EndSession(ctx)
	_, err = session.WithTransaction(ctx, func(sessionContext context.Context) (any, error) {
		return nil, use(&mongoRepository{ctx: sessionContext, db: m.db})
	})
	return err
}

func (m *MongoStore) EnsureIndexes(ctx context.Context) error {
	specs := map[string][]mongo.IndexModel{
		"lefit_sessions": {{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "startsAt", Value: 1}}}},
		"lefit_bookings": {
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "idempotencyKey", Value: 1}}, Options: options.Index().SetUnique(true)},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "sessionId", Value: 1}}, Options: options.Index().SetUnique(true).SetPartialFilterExpression(bson.M{"status": string(BookingBooked)})},
			{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "createdAt", Value: -1}}},
		},
		"lefit_orders":         {{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "idempotencyKey", Value: 1}}, Options: options.Index().SetUnique(true)}},
		"lefit_cards":          {{Keys: bson.D{{Key: "accountId", Value: 1}, {Key: "storeId", Value: 1}}, Options: options.Index().SetUnique(true)}},
		"lefit_passes":         {{Keys: bson.D{{Key: "tokenHash", Value: 1}}, Options: options.Index().SetUnique(true)}, {Keys: bson.D{{Key: "expiresAt", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(86400)}},
		"lefit_access_records": {{Keys: bson.D{{Key: "storeId", Value: 1}, {Key: "verifiedAt", Value: -1}}}},
	}
	for collection, models := range specs {
		if _, err := m.db.Collection(collection).Indexes().CreateMany(ctx, models); err != nil {
			return err
		}
	}
	_, err := m.db.Collection("_schema_meta").UpdateOne(ctx, bson.M{"_id": "lefit"}, bson.M{"$setOnInsert": bson.M{"version": 1, "createdAt": time.Now().UTC()}}, options.UpdateOne().SetUpsert(true))
	return err
}

type mongoRepository struct {
	ctx context.Context
	db  *mongo.Database
}

func (r *mongoRepository) StoreByID(id string) (Store, error) {
	return mongoGet[Store](r, "lefit_stores", id)
}
func (r *mongoRepository) InsertStore(value Store) error {
	return mongoInsert(r, "lefit_stores", value)
}
func (r *mongoRepository) UpdateStore(value Store) error {
	return mongoUpdate(r, "lefit_stores", value.ID, value)
}
func (r *mongoRepository) ListStores(page Page) ([]Store, error) {
	return mongoList[Store](r, "lefit_stores", bson.M{}, bson.D{{Key: "createdAt", Value: -1}}, page)
}
func (r *mongoRepository) CourseByID(id string) (Course, error) {
	return mongoGet[Course](r, "lefit_courses", id)
}
func (r *mongoRepository) InsertCourse(value Course) error {
	return mongoInsert(r, "lefit_courses", value)
}
func (r *mongoRepository) UpdateCourse(value Course) error {
	return mongoUpdate(r, "lefit_courses", value.ID, value)
}
func (r *mongoRepository) ListCourses(page Page) ([]Course, error) {
	return mongoList[Course](r, "lefit_courses", bson.M{}, bson.D{{Key: "name", Value: 1}}, page)
}
func (r *mongoRepository) SessionByID(id string) (ClassSession, error) {
	return mongoGet[ClassSession](r, "lefit_sessions", id)
}
func (r *mongoRepository) InsertSession(value ClassSession) error {
	return mongoInsert(r, "lefit_sessions", value)
}
func (r *mongoRepository) UpdateSession(value ClassSession) error {
	return mongoUpdate(r, "lefit_sessions", value.ID, value)
}
func (r *mongoRepository) ListSessions(storeID string, from time.Time, page Page) ([]ClassSession, error) {
	filter := bson.M{"startsAt": bson.M{"$gte": from}}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoList[ClassSession](r, "lefit_sessions", filter, bson.D{{Key: "startsAt", Value: 1}}, page)
}
func (r *mongoRepository) ReserveCapacity(id string) error {
	result, err := r.db.Collection("lefit_sessions").UpdateOne(r.ctx, bson.M{"_id": id, "cancelledAt": bson.M{"$exists": false}, "$expr": bson.M{"$lt": []any{"$bookedCount", "$capacity"}}}, bson.M{"$inc": bson.M{"bookedCount": 1}})
	if err != nil {
		return err
	}
	if result.MatchedCount == 0 {
		return ErrCapacity
	}
	return nil
}
func (r *mongoRepository) ReleaseCapacity(id string) error {
	_, err := r.db.Collection("lefit_sessions").UpdateOne(r.ctx, bson.M{"_id": id, "bookedCount": bson.M{"$gt": 0}}, bson.M{"$inc": bson.M{"bookedCount": -1}})
	return err
}
func (r *mongoRepository) BookingByID(id string) (Booking, error) {
	return mongoGet[Booking](r, "lefit_bookings", id)
}
func (r *mongoRepository) BookingByIdempotency(accountID, key string) (Booking, error) {
	return mongoFindOne[Booking](r, "lefit_bookings", bson.M{"accountId": accountID, "idempotencyKey": key})
}
func (r *mongoRepository) InsertBooking(value Booking) error {
	return mongoInsert(r, "lefit_bookings", value)
}
func (r *mongoRepository) UpdateBooking(value Booking) error {
	return mongoUpdate(r, "lefit_bookings", value.ID, value)
}
func (r *mongoRepository) ListBookingsByAccount(accountID string, page Page) ([]Booking, error) {
	return mongoList[Booking](r, "lefit_bookings", bson.M{"accountId": accountID}, bson.D{{Key: "createdAt", Value: -1}}, page)
}
func (r *mongoRepository) ListBookingsBySession(sessionID string) ([]Booking, error) {
	return mongoList[Booking](r, "lefit_bookings", bson.M{"sessionId": sessionID}, bson.D{{Key: "createdAt", Value: 1}}, Page{Limit: 10000})
}
func (r *mongoRepository) ActiveBookingsByAccountStore(accountID, storeID string) ([]Booking, error) {
	return mongoList[Booking](r, "lefit_bookings", bson.M{"accountId": accountID, "storeId": storeID, "status": BookingBooked}, bson.D{{Key: "startsAt", Value: 1}}, Page{Limit: 10000})
}
func (r *mongoRepository) ProductByID(id string) (Product, error) {
	return mongoGet[Product](r, "lefit_products", id)
}
func (r *mongoRepository) InsertProduct(value Product) error {
	return mongoInsert(r, "lefit_products", value)
}
func (r *mongoRepository) UpdateProduct(value Product) error {
	return mongoUpdate(r, "lefit_products", value.ID, value)
}
func (r *mongoRepository) ListProducts(storeID string) ([]Product, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoList[Product](r, "lefit_products", filter, bson.D{{Key: "name", Value: 1}}, Page{Limit: 1000})
}
func (r *mongoRepository) OrderByID(id string) (Order, error) {
	return mongoGet[Order](r, "lefit_orders", id)
}
func (r *mongoRepository) OrderByIdempotency(accountID, key string) (Order, error) {
	return mongoFindOne[Order](r, "lefit_orders", bson.M{"accountId": accountID, "idempotencyKey": key})
}
func (r *mongoRepository) InsertOrder(value Order) error {
	return mongoInsert(r, "lefit_orders", value)
}
func (r *mongoRepository) UpdateOrder(value Order) error {
	return mongoUpdate(r, "lefit_orders", value.ID, value)
}
func (r *mongoRepository) ListOrdersByAccount(accountID string) ([]Order, error) {
	return mongoList[Order](r, "lefit_orders", bson.M{"accountId": accountID}, bson.D{{Key: "createdAt", Value: -1}}, Page{Limit: 1000})
}
func (r *mongoRepository) ListOrders(storeID string, status OrderStatus) ([]Order, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	if status != "" {
		filter["status"] = status
	}
	return mongoList[Order](r, "lefit_orders", filter, bson.D{{Key: "createdAt", Value: -1}}, Page{Limit: 1000})
}
func (r *mongoRepository) CardByAccountStore(accountID, storeID string) (Card, error) {
	return mongoFindOne[Card](r, "lefit_cards", bson.M{"accountId": accountID, "storeId": storeID})
}
func (r *mongoRepository) InsertCard(value Card) error { return mongoInsert(r, "lefit_cards", value) }
func (r *mongoRepository) UpdateCard(value Card) error {
	return mongoUpdate(r, "lefit_cards", value.ID, value)
}
func (r *mongoRepository) ListCardsByAccount(accountID string) ([]Card, error) {
	return mongoList[Card](r, "lefit_cards", bson.M{"accountId": accountID}, bson.D{{Key: "expiresAt", Value: -1}}, Page{Limit: 1000})
}
func (r *mongoRepository) InsertPass(value Pass) error { return mongoInsert(r, "lefit_passes", value) }
func (r *mongoRepository) PassByID(id string) (Pass, error) {
	return mongoGet[Pass](r, "lefit_passes", id)
}
func (r *mongoRepository) UpdatePass(value Pass) error {
	return mongoUpdate(r, "lefit_passes", value.ID, value)
}
func (r *mongoRepository) InsertAccessRecord(value AccessRecord) error {
	return mongoInsert(r, "lefit_access_records", value)
}
func (r *mongoRepository) ListAccessRecords(storeID string, page Page) ([]AccessRecord, error) {
	filter := bson.M{}
	if storeID != "" {
		filter["storeId"] = storeID
	}
	return mongoList[AccessRecord](r, "lefit_access_records", filter, bson.D{{Key: "verifiedAt", Value: -1}}, page)
}

func mongoGet[T any](r *mongoRepository, collection, id string) (T, error) {
	return mongoFindOne[T](r, collection, bson.M{"_id": id})
}
func mongoFindOne[T any](r *mongoRepository, collection string, filter bson.M) (T, error) {
	var value T
	err := r.db.Collection(collection).FindOne(r.ctx, filter).Decode(&value)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return value, ErrNotFound
	}
	return value, err
}
func mongoInsert(r *mongoRepository, collection string, value any) error {
	_, err := r.db.Collection(collection).InsertOne(r.ctx, value)
	if mongo.IsDuplicateKeyError(err) {
		return ErrConflict
	}
	return err
}
func mongoUpdate(r *mongoRepository, collection, id string, value any) error {
	result, err := r.db.Collection(collection).ReplaceOne(r.ctx, bson.M{"_id": id}, value)
	if mongo.IsDuplicateKeyError(err) {
		return ErrConflict
	}
	if err == nil && result.MatchedCount == 0 {
		return ErrNotFound
	}
	return err
}
func mongoList[T any](r *mongoRepository, collection string, filter bson.M, sort bson.D, page Page) ([]T, error) {
	if page.Limit <= 0 {
		page.Limit = 50
	}
	cursor, err := r.db.Collection(collection).Find(r.ctx, filter, options.Find().SetSort(sort).SetSkip(int64(page.Offset)).SetLimit(int64(page.Limit)))
	if err != nil {
		return nil, err
	}
	defer cursor.Close(r.ctx)
	values := make([]T, 0)
	err = cursor.All(r.ctx, &values)
	return values, err
}
