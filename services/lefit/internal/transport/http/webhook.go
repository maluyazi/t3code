package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"app/services/lefit/internal/domain"
	"app/services/lefit/internal/service"
)

func RegisterPaymentWebhooks(mux *http.ServeMux, payments *service.PaymentService) {
	mux.HandleFunc("POST /webhooks/payment/{provider}", func(w http.ResponseWriter, r *http.Request) {
		provider := r.PathValue("provider")
		if provider != payments.Provider.Name() {
			http.Error(w, "unknown payment provider", http.StatusNotFound)
			return
		}
		event, err := payments.Provider.ParseWebhook(r)
		if err != nil {
			status := http.StatusBadRequest
			var domainErr *domain.DomainError
			if errors.As(err, &domainErr) {
				switch domainErr.Kind {
				case domain.ErrPermissionDenied:
					status = http.StatusForbidden
				case domain.ErrUnimplemented:
					status = http.StatusNotImplemented
				}
			}
			http.Error(w, "invalid webhook request", status)
			return
		}
		order, err := payments.HandlePaymentWebhook(r.Context(), event)
		if err != nil {
			status := http.StatusInternalServerError
			msg := "webhook processing failed"
			var domainErr *domain.DomainError
			if errors.As(err, &domainErr) {
				switch domainErr.Kind {
				case domain.ErrInvalidArgument:
					status, msg = http.StatusBadRequest, "invalid webhook event"
				case domain.ErrNotFoundKind:
					status, msg = http.StatusNotFound, "order not found"
				case domain.ErrFailedPrecondition:
					status, msg = http.StatusConflict, "order state conflict"
				}
			} else if errors.Is(err, domain.ErrNotFound) {
				status, msg = http.StatusNotFound, "order not found"
			} else {
				slog.Error("payment webhook failed", "provider", provider, "order_id", event.OrderID, "error", err)
			}
			http.Error(w, msg, status)
			return
		}
		w.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"orderId": order.ID,
			"status":  order.Status,
			"acked":   true,
		})
	})
}
