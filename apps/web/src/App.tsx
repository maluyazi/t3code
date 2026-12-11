import { useEffect, useState, useSyncExternalStore } from "react";
import { useApp, useAuthState } from "./state";
import { Login } from "./Login";
import { Files, Notifications, Profile, Settings } from "./pages";

type Page = "profile" | "notifications" | "files" | "settings";

export function App() {
  const { auth, t } = useApp();
  const state = useAuthState();
  const [page, setPage] = useState<Page>("profile");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === ",") {
        event.preventDefault();
        setPage("settings");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (state.status === "restoring") {
    return <main className="centered"><span className="spinner" aria-label={t("loading")} /></main>;
  }
  if (state.status === "anonymous" || !state.session) return <Login />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">A</span><span>{t("appName")}</span></div>
        <nav aria-label="Main navigation">
          <NavButton active={page === "profile"} onClick={() => setPage("profile")} label={t("profile")} icon="◉" />
          <NavButton active={page === "notifications"} onClick={() => setPage("notifications")} label={t("notifications")} icon="◇" />
          <NavButton active={page === "files"} onClick={() => setPage("files")} label={t("files")} icon="▱" />
          <NavButton active={page === "settings"} onClick={() => setPage("settings")} label={t("settings")} icon="⚙" />
        </nav>
        <div className="account-card">
          <div className="avatar">{state.session.account.displayName.slice(0, 1).toUpperCase()}</div>
          <div><strong>{state.session.account.displayName}</strong><small>{state.session.account.phone || state.session.account.email}</small></div>
        </div>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div><p className="eyebrow">WORKSPACE</p><h1>{t(page)}</h1></div>
          <button className="button ghost" onClick={() => void auth.signOut()}>{t("signOut")}</button>
        </header>
        {page === "profile" && <Profile />}
        {page === "notifications" && <Notifications />}
        {page === "files" && <Files />}
        {page === "settings" && <Settings />}
      </main>
    </div>
  );
}

function NavButton({ active, onClick, label, icon }: { active: boolean; onClick(): void; label: string; icon: string }) {
  return <button className={`nav-item ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}><span aria-hidden>{icon}</span>{label}</button>;
}
