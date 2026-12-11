package service

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"strings"

	"app/services/lefit/internal/domain"
)

func required(value, field string, max int) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" || len([]rune(value)) > max {
		return "", domain.InvalidArgument(fmt.Sprintf("invalid %s", field))
	}
	return value, nil
}

func optionalIdempotencyKey(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", nil
	}
	if len(value) < 8 || len(value) > 128 {
		return "", domain.InvalidArgument("idempotency key must contain 8-128 characters")
	}
	return value, nil
}

func requiredIdempotencyKey(value string) (string, error) {
	value = strings.TrimSpace(value)
	if len(value) < 8 || len(value) > 128 {
		return "", domain.InvalidArgument("idempotency key must contain 8-128 characters")
	}
	return value, nil
}

func newID() string {
	value := make([]byte, 16)
	if _, err := rand.Read(value); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(value)
}
