import { useEffect, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import { cardIsActive, EntryPassController } from "@app/lefit-core";
import { useApp } from "../state";
import { useLeFit, useLeFitState } from "./context";

export function EntryPass() {
  const { settings, t } = useApp();
  const lefit = useLeFit();
  const state = useLeFitState();
  const activeCards = state.member.cards.filter((card) => cardIsActive(card));
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [controller] = useState(() => new EntryPassController(lefit));
  const passState = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  const effectiveStoreId = activeCards.some(
    (card) => card.storeId === selectedStoreId,
  )
    ? selectedStoreId
    : (activeCards[0]?.storeId ?? "");

  useEffect(() => {
    controller.start(effectiveStoreId);
    return () => controller.stop();
  }, [controller, effectiveStoreId]);

  useEffect(() => {
    let alive = true;
    if (!passState.token) {
      setQrUrl("");
      return;
    }
    QRCode.toDataURL(passState.token, { width: 220, margin: 1 })
      .then((url) => {
        if (alive) setQrUrl(url);
      })
      .catch(() => {
        if (alive) setQrUrl("");
      });
    return () => {
      alive = false;
    };
  }, [passState.token]);

  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("entryPass")}</h2>
          <p>{t("passFooter")}</p>
        </div>
        {activeCards.length > 1 && (
          <select
            aria-label={t("selectStore")}
            value={effectiveStoreId}
            onChange={(event) => setSelectedStoreId(event.target.value)}
          >
            {activeCards.map((card) => (
              <option key={card.id} value={card.storeId}>
                {card.storeName}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="pass-stage">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt="Dynamic entry QR code"
            width={220}
            height={220}
          />
        ) : (
          <div className="empty-state">
            ▦<p>{effectiveStoreId ? t("loading") : t("buyMembership")}</p>
          </div>
        )}
        {passState.expiresAt && (
          <p className="muted">
            {t("validUntil")}{" "}
            {passState.expiresAt.toLocaleTimeString(settings.locale)}
          </p>
        )}
        {passState.error && (
          <p className="error" role="alert">
            {passState.error}
          </p>
        )}
        <label className="pass-token">
          {t("currentPass")}
          <input value={passState.token} readOnly />
        </label>
      </div>
    </section>
  );
}
