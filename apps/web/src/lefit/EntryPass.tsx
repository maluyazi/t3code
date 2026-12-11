import { useEffect, useState } from "react";
import * as QRCode from "qrcode";
import { CardStatus } from "@app/api/lefit/payment/v1/payment_pb.ts";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { displayError } from "@app/core";
import { useApp, useLeFitState } from "../state";
import { fullDate } from "./format";

export function EntryPass() {
  const { lefit, t } = useApp();
  const state = useLeFitState();
  const activeCards = state.cards.filter(
    (card) => card.status === CardStatus.ACTIVE,
  );
  const [storeId, setStoreId] = useState("");
  const [pass, setPass] = useState<{ token: string; expiresAt: Date }>();
  const [image, setImage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!activeCards.some((card) => card.storeId === storeId))
      setStoreId(activeCards[0]?.storeId ?? "");
  }, [activeCards, storeId]);

  useEffect(() => {
    if (!storeId) {
      setPass(undefined);
      setImage("");
      return;
    }
    let active = true;
    const refresh = async () => {
      setError("");
      try {
        const value = await lefit.createPass(storeId);
        const image = await QRCode.toDataURL(value.token, {
          width: 480,
          margin: 2,
          color: { dark: "#17201a", light: "#ffffff" },
        });
        if (!active) return;
        setPass({
          token: value.token,
          expiresAt: value.expiresAt
            ? timestampDate(value.expiresAt)
            : new Date(),
        });
        setImage(image);
      } catch (error) {
        if (active) {
          setError(displayError(error));
          setPass(undefined);
          setImage("");
        }
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 45_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [storeId, lefit]);

  return (
    <section className="entry-layout">
      <div className="card pass-card">
        <span className="eyebrow">DYNAMIC · SINGLE USE</span>
        <h2>
          {activeCards.find((card) => card.storeId === storeId)?.storeName ??
            t("entryPass")}
        </h2>
        {activeCards.length > 1 && (
          <select
            aria-label={t("selectStore")}
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
          >
            {activeCards.map((card) => (
              <option key={card.id} value={card.storeId}>
                {card.storeName}
              </option>
            ))}
          </select>
        )}
        {image ? (
          <img className="qr-code" src={image} alt="Dynamic entry QR code" />
        ) : (
          <div className="qr-code qr-placeholder">
            <span className="spinner" />
          </div>
        )}
        {pass && (
          <p className="pass-expiry">
            Valid until {pass.expiresAt.toLocaleTimeString()} · Rotates
            automatically
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!storeId && !state.loading && <p>{t("buyMembership")}</p>}
      </div>
      <div className="card pass-instructions">
        <h2>Ready when you are.</h2>
        <ol>
          <li>Open this page at the store entrance.</li>
          <li>Keep the app online while the staff verifies the code.</li>
          <li>Each code can be accepted only once.</li>
        </ol>
        <p>
          Membership cards and access eligibility are checked again by the
          server. A screenshot is not a reusable credential.
        </p>
        {activeCards[0] && (
          <p className="subtle-note">
            {t("validUntil")}{" "}
            {fullDate(
              activeCards.find((card) => card.storeId === storeId)?.expiresAt,
            )}
          </p>
        )}
        <details>
          <summary>Simulator token</summary>
          <label>
            {t("currentPass")}
            <textarea
              readOnly
              value={pass?.token ?? ""}
              aria-label={t("currentPass")}
              rows={4}
              onFocus={(event) => event.target.select()}
            />
          </label>
        </details>
      </div>
    </section>
  );
}
