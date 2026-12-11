import { useState, useSyncExternalStore, type FormEvent } from "react";
import { useApp, useAuthState } from "./state";

export function Profile() {
  const { auth, notices, t } = useApp();
  const state = useAuthState();
  const [name, setName] = useState(state.session?.account.displayName ?? "");

  async function save(event: FormEvent) {
    event.preventDefault();
    await auth.updateProfile(name);
    notices.push(t("saved"), t("profile"));
  }

  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("profile")}</h2>
          <p>Your identity is shared across every signed-in surface.</p>
        </div>
        <span className="badge success">ACTIVE</span>
      </div>
      <form onSubmit={save} className="form-stack">
        <label>
          {t("displayName")}
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={40}
            required
          />
        </label>
        <label>
          {t("phone")}
          <input value={state.session?.account.phone ?? "—"} disabled />
        </label>
        <button className="button primary self-start" type="submit">
          {t("save")}
        </button>
      </form>
    </section>
  );
}

export function Notifications() {
  const { notices, t } = useApp();
  const items = useSyncExternalStore(
    notices.subscribe,
    () => notices.snapshot,
    () => notices.snapshot,
  );
  return (
    <section className="card content-card">
      <div className="section-heading">
        <h2>{t("notifications")}</h2>
        {items.length > 0 && (
          <button
            className="button ghost"
            onClick={() => notices.markAllRead()}
          >
            Mark all read
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <div className="empty-state">
          ◇<p>{t("noNotifications")}</p>
        </div>
      ) : (
        <div className="notice-list">
          {items.map((notice) => (
            <article key={notice.id} className="notice">
              <span className={notice.read ? "dot read" : "dot"} />
              <div>
                <strong>{notice.title}</strong>
                <p>{notice.body}</p>
                <small>{notice.createdAt.toLocaleString()}</small>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function Files() {
  const { t } = useApp();
  const remote = Boolean(import.meta.env.VITE_API_URL);
  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("files")}</h2>
          <p>Metadata and binary storage stay behind one provider boundary.</p>
        </div>
      </div>
      <div className="empty-state">
        ▱
        <p>
          {remote
            ? "File APIs are ready through the configured storage provider."
            : "File storage is unavailable with Mock Auth. Configure VITE_API_URL to enable the optional infra."}
        </p>
        {remote && (
          <label className="button primary self-start">
            {t("upload")}
            <input type="file" hidden />
          </label>
        )}
      </div>
    </section>
  );
}

export function Settings() {
  const { settings, setSettings, t } = useApp();
  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("settings")}</h2>
          <p>Preferences are local to this device.</p>
        </div>
      </div>
      <div className="settings-row">
        <div>
          <strong>{t("language")}</strong>
          <p>Choose the interface language.</p>
        </div>
        <select
          aria-label={t("language")}
          value={settings.locale}
          onChange={(event) =>
            setSettings({
              ...settings,
              locale: event.target.value as "zh-CN" | "en-US",
            })
          }
        >
          <option value="zh-CN">简体中文</option>
          <option value="en-US">English</option>
        </select>
      </div>
      <div className="settings-row">
        <div>
          <strong>{t("theme")}</strong>
          <p>System follows your operating system.</p>
        </div>
        <select
          aria-label={t("theme")}
          value={settings.theme}
          onChange={(event) =>
            setSettings({
              ...settings,
              theme: event.target.value as "light" | "dark" | "system",
            })
          }
        >
          <option value="light">{t("light")}</option>
          <option value="dark">{t("dark")}</option>
          <option value="system">{t("system")}</option>
        </select>
      </div>
    </section>
  );
}
