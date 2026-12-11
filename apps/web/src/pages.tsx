import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { errorMessage, type StoredFile } from "@app/core";
import { useApp, useAuthState } from "./state";

export function Profile() {
  const { auth, notices, t } = useApp();
  const state = useAuthState();
  const [name, setName] = useState(state.session?.account.displayName ?? "");

  useEffect(() => {
    setName(state.session?.account.displayName ?? "");
  }, [state.session?.account.displayName]);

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
          <p>{t("profileSubtitle")}</p>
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
  const channels = notices.listExternalChannels();

  return (
    <section className="card content-card">
      <div className="section-heading">
        <h2>{t("notifications")}</h2>
        {items.length > 0 && (
          <button
            className="button ghost"
            onClick={() => notices.markAllRead()}
          >
            {t("markAllRead")}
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
      <div className="settings-row">
        <div>
          <strong>{t("channelsTitle")}</strong>
          <p>
            {channels
              .map(
                (channel) =>
                  `${channel.name}: ${channel.configured ? t("channelConfigured") : t("channelUnsupported")}`,
              )
              .join(" · ")}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Files() {
  const { files, notices, t } = useApp();
  const [items, setItems] = useState<readonly StoredFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!files) return;
    let active = true;
    setBusy(true);
    files
      .listFiles()
      .then((list) => {
        if (active) setItems(list);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [files]);

  async function onUpload(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected || !files) return;
    setBusy(true);
    setError("");
    try {
      const bytes = new Uint8Array(await selected.arrayBuffer());
      const key = `upload-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
      const uploaded = await files.uploadFile(
        selected.name,
        selected.type || "application/octet-stream",
        bytes,
        key,
      );
      setItems((prev) => [uploaded, ...prev]);
      notices.push(t("upload"), uploaded.name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (!files) return;
    setBusy(true);
    setError("");
    try {
      await files.deleteFile(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card content-card">
      <div className="section-heading">
        <div>
          <h2>{t("files")}</h2>
          <p>{t("filesSubtitle")}</p>
        </div>
        {files && (
          <label className="button primary">
            {t("upload")}
            <input type="file" hidden disabled={busy} onChange={onUpload} />
          </label>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!files ? (
        <div className="empty-state">
          ▱<p>{t("filesUnavailable")}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          ▱<p>{t("noFiles")}</p>
        </div>
      ) : (
        <div className="notice-list">
          {items.map((item) => (
            <article key={item.id} className="settings-row">
              <div>
                <strong>{item.name}</strong>
                <p>
                  {item.contentType} · {item.sizeBytes} bytes
                </p>
              </div>
              <button
                className="button ghost"
                disabled={busy}
                onClick={() => void onDelete(item.id)}
              >
                {t("delete")}
              </button>
            </article>
          ))}
        </div>
      )}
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
          <p>{t("settingsSubtitle")}</p>
        </div>
      </div>
      <div className="settings-row">
        <div>
          <strong>{t("language")}</strong>
          <p>{t("languageSubtitle")}</p>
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
          <p>{t("themeSubtitle")}</p>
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
