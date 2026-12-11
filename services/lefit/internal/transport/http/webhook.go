package httpapi

import (
	"encoding/json"
	"net/http"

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
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		order, err := payments.HandlePaymentWebhook(r.Context(), event)
		if err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"orderId": order.ID,
			"status":  order.Status,
		})
	})
}
