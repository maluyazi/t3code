package store

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Mongo struct {
	db *mongo.Database
}

func NewMongo(db *mongo.Database) *Mongo { return &Mongo{db: db} }

func (m *Mongo) Database() *mongo.Database { return m.db }

func (m *Mongo) EnsureIndexes(ctx context.Context) error {
	indexes := []struct {
		collection string
		models     []mongo.IndexModel
	}{
		{"accounts", []mongo.IndexModel{
			{Keys: bson.D{{Key: "phone", Value: 1}}, Options: options.Index().SetUnique(true).SetPartialFilterExpression(bson.M{"phone": bson.M{"$type": "string"}})},
			{Keys: bson.D{{Key: "email", Value: 1}}, Options: options.Index().SetUnique(true).SetPartialFilterExpression(bson.M{"email": bson.M{"$type": "string"}})},
		}},
		{"sessions", []mongo.IndexModel{{Keys: bson.D{{Key: "expiresAt", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(0)}}},
		{"files", []mongo.IndexModel{
			{Keys: bson.D{{Key: "ownerId", Value: 1}, {Key: "idempotencyKey", Value: 1}}, Options: options.Index().SetUnique(true)},
			{Keys: bson.D{{Key: "ownerId", Value: 1}, {Key: "createdAt", Value: -1}}},
		}},
	}
	for _, index := range indexes {
		if _, err := m.db.Collection(index.collection).Indexes().CreateMany(ctx, index.models); err != nil {
			return fmt.Errorf("create %s indexes: %w", index.collection, err)
		}
	}
	_, err := m.db.Collection("_schema_meta").UpdateOne(ctx, bson.M{"_id": "base"}, bson.M{"$setOnInsert": bson.M{"version": 1, "createdAt": time.Now().UTC()}}, options.UpdateOne().SetUpsert(true))
	return err
}

func (m *Mongo) AccountByID(ctx context.Context, id string) (Account, error) {
	return findOne[Account](ctx, m.db.Collection("accounts"), bson.M{"_id": id})
}
func (m *Mongo) AccountByPhone(ctx context.Context, phone string) (Account, error) {
	return findOne[Account](ctx, m.db.Collection("accounts"), bson.M{"phone": phone})
}
func (m *Mongo) AccountByEmail(ctx context.Context, email string) (Account, error) {
	return findOne[Account](ctx, m.db.Collection("accounts"), bson.M{"email": email})
}
func (m *Mongo) InsertAccount(ctx context.Context, account Account) error {
	_, err := m.db.Collection("accounts").InsertOne(ctx, account)
	return mongoError(err)
}
func (m *Mongo) UpdateAccount(ctx context.Context, account Account) error {
	result, err := m.db.Collection("accounts").ReplaceOne(ctx, bson.M{"_id": account.ID}, account)
	if err == nil && result.MatchedCount == 0 {
		err = ErrNotFound
	}
	return err
}
func (m *Mongo) InsertSession(ctx context.Context, session Session) error {
	_, err := m.db.Collection("sessions").InsertOne(ctx, session)
	return err
}
func (m *Mongo) SessionByTokenHash(ctx context.Context, hash string) (Session, error) {
	return findOne[Session](ctx, m.db.Collection("sessions"), bson.M{"_id": hash})
}
func (m *Mongo) DeleteSession(ctx context.Context, hash string) error {
	_, err := m.db.Collection("sessions").DeleteOne(ctx, bson.M{"_id": hash})
	return err
}
func (m *Mongo) InsertFile(ctx context.Context, file File) error {
	_, err := m.db.Collection("files").InsertOne(ctx, file)
	return mongoError(err)
}
func (m *Mongo) FileByID(ctx context.Context, id string) (File, error) {
	return findOne[File](ctx, m.db.Collection("files"), bson.M{"_id": id})
}
func (m *Mongo) FileByIdempotencyKey(ctx context.Context, ownerID, key string) (File, error) {
	return findOne[File](ctx, m.db.Collection("files"), bson.M{"ownerId": ownerID, "idempotencyKey": key})
}
func (m *Mongo) ListFiles(ctx context.Context, ownerID string, offset, limit int) ([]File, error) {
	cursor, err := m.db.Collection("files").Find(ctx, bson.M{"ownerId": ownerID}, options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}).SetSkip(int64(offset)).SetLimit(int64(limit)))
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)
	files := make([]File, 0)
	err = cursor.All(ctx, &files)
	return files, err
}
func (m *Mongo) DeleteFile(ctx context.Context, id string) error {
	_, err := m.db.Collection("files").DeleteOne(ctx, bson.M{"_id": id})
	return err
}

func findOne[T any](ctx context.Context, collection *mongo.Collection, filter bson.M) (T, error) {
	var result T
	err := collection.FindOne(ctx, filter).Decode(&result)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return result, ErrNotFound
	}
	return result, err
}

func mongoError(err error) error {
	if mongo.IsDuplicateKeyError(err) {
		return ErrConflict
	}
	return err
}

func EncodePageToken(offset int) string {
	return base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprint(offset)))
}
func DecodePageToken(token string) (int, error) {
	if token == "" {
		return 0, nil
	}
	decoded, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil {
		return 0, err
	}
	var offset int
	_, err = fmt.Sscanf(string(decoded), "%d", &offset)
	if err != nil || offset < 0 {
		return 0, errors.New("invalid page token")
	}
	return offset, nil
}
