import { useState, type FormEvent } from "react";
import { errorMessage } from "@app/core";
import { useApp, useAuthState } from "./state";

export function Login() {
  const { auth, config, t } = useApp();
  const state = useAuthState();
  const [mode, setMode] = useState<"phone" | "password">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(
    config.defaultEmail ?? "demo@example.test",
  );
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [actionError, setActionError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setActionError("");
    setBusy(true);
    try {
      if (mode === "phone") await auth.signInWithPhone(phone, code);
      else await auth.signInWithPassword(email, password);
    } catch {
      // AuthController exposes the error to this form.
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setBusy(true);
    setActionError("");
    try {
      await auth.sendPhoneCode(phone);
      setCodeSent(true);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const displayError = actionError || state.error;

  return (
    <main className="login-page">
      <section className="login-intro">
        <div className="brand">
          <span className="brand-mark">{config.brandMark}</span>
          <span>{t("appName")}</span>
        </div>
        <div>
          <p className="eyebrow">{config.loginEyebrow}</p>
          <h1>{config.loginHeadline}</h1>
          <p>{config.loginDescription}</p>
        </div>
        <small>{config.loginFooter}</small>
      </section>
      <section className="login-panel">
        <form className="card login-card" onSubmit={submit}>
          <p className="eyebrow">{t("appName")}</p>
          <h2>{t("welcome")}</h2>
          <div className="segmented" aria-label="Authentication method">
            <button
              type="button"
              className={mode === "phone" ? "selected" : ""}
              onClick={() => setMode("phone")}
            >
              {t("phone")}
            </button>
            <button
              type="button"
              className={mode === "password" ? "selected" : ""}
              onClick={() => setMode("password")}
            >
              {t("password")}
            </button>
          </div>
          {mode === "phone" ? (
            <>
              <label>
                {t("phone")}
                <input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={t("phonePlaceholder")}
                  autoComplete="tel"
                  required
                />
              </label>
              <label>
                {t("code")}
                <div className="input-row">
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    inputMode="numeric"
                    maxLength={6}
                    required
                  />
                  <button
                    className="button secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void sendCode()}
                  >
                    {codeSent ? "✓" : t("sendCode")}
                  </button>
                </div>
              </label>
              <p className="hint">{t("mockHint")}</p>
            </>
          ) : (
            <>
              <label>
                {t("email")}
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  required
                />
              </label>
              <label>
                {t("password")}
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  required
                />
              </label>
              {config.passwordHint && (
                <p className="hint">{config.passwordHint}</p>
              )}
            </>
          )}
          {displayError && (
            <p className="error" role="alert">
              {displayError}
            </p>
          )}
          <button className="button primary wide" disabled={busy} type="submit">
            {busy ? t("loading") : t("signIn")}
          </button>
        </form>
      </section>
    </main>
  );
}
