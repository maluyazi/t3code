import { useEffect, useState } from "react";
import { useApp, useAuthState, useLeFitState } from "./state";
import { Login } from "./Login";
import { Settings, Profile } from "./pages";
import { Discover } from "./lefit/Discover";
import { Bookings } from "./lefit/Bookings";
import { Membership } from "./lefit/Membership";
import { EntryPass } from "./lefit/EntryPass";
import { Operations, Orders, AccessControl } from "./lefit/Admin";

type Workspace = "member" | "admin";
type Page =
  | "discover"
  | "bookings"
  | "membership"
  | "entryPass"
  | "operations"
  | "orders"
  | "accessScanner"
  | "profile"
  | "settings";

export function App() {
  const { auth, lefit, t } = useApp();
  const state = useAuthState();
  const business = useLeFitState();
  const account = state.session?.account;
  const [workspace, setWorkspace] = useState<Workspace>(
    account?.roles.includes("operations_admin") ? "admin" : "member",
  );
  const [page, setPage] = useState<Page>(
    workspace === "admin" ? "operations" : "discover",
  );

  useEffect(() => {
    if (!account) return;
    const nextWorkspace: Workspace = account.roles.includes("operations_admin")
      ? "admin"
      : "member";
    setWorkspace(nextWorkspace);
    setPage(nextWorkspace === "admin" ? "operations" : "discover");
  }, [account?.id, lefit]);

  useEffect(() => {
    if (account) lefit.refresh().catch(() => undefined);
  }, [account?.id, page, lefit]);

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

  if (state.status === "restoring")
    return (
      <main className="centered">
        <span className="spinner" aria-label={t("loading")} />
      </main>
    );
  if (state.status === "anonymous" || !account) return <Login />;

  const switchWorkspace = (next: Workspace) => {
    setWorkspace(next);
    setPage(next === "admin" ? "operations" : "discover");
  };
  const signOut = async () => {
    await auth.signOut();
    await lefit.refresh();
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">P</span>
          <span>{t("appName")}</span>
        </div>
        {account.roles.includes("member") &&
          account.roles.includes("operations_admin") && (
            <div className="workspace-switch">
              <button
                className={workspace === "member" ? "selected" : ""}
                onClick={() => switchWorkspace("member")}
              >
                {t("member")}
              </button>
              <button
                className={workspace === "admin" ? "selected" : ""}
                onClick={() => switchWorkspace("admin")}
              >
                {t("admin")}
              </button>
            </div>
          )}
        <nav aria-label="Main navigation">
          {workspace === "member" ? (
            <>
              <NavButton
                page="discover"
                current={page}
                setPage={setPage}
                label={t("discover")}
                icon="◫"
              />
              <NavButton
                page="bookings"
                current={page}
                setPage={setPage}
                label={t("bookings")}
                icon="✓"
              />
              <NavButton
                page="membership"
                current={page}
                setPage={setPage}
                label={t("membership")}
                icon="▭"
              />
              <NavButton
                page="entryPass"
                current={page}
                setPage={setPage}
                label={t("entryPass")}
                icon="▦"
              />
            </>
          ) : (
            <>
              <NavButton
                page="operations"
                current={page}
                setPage={setPage}
                label={t("operations")}
                icon="◫"
              />
              <NavButton
                page="orders"
                current={page}
                setPage={setPage}
                label={t("orders")}
                icon="▤"
              />
              <NavButton
                page="accessScanner"
                current={page}
                setPage={setPage}
                label={t("accessScanner")}
                icon="▦"
              />
            </>
          )}
          <div className="nav-divider" />
          <NavButton
            page="profile"
            current={page}
            setPage={setPage}
            label={t("profile")}
            icon="◉"
          />
          <NavButton
            page="settings"
            current={page}
            setPage={setPage}
            label={t("settings")}
            icon="⚙"
          />
        </nav>
        <div className="account-card">
          <div className="avatar">
            {account.displayName.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <strong>{account.displayName}</strong>
            <small>{workspace === "admin" ? t("admin") : t("member")}</small>
          </div>
        </div>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">
              PACE · {workspace === "admin" ? "OPERATIONS" : "MEMBER"}
            </p>
            <h1>{t(page)}</h1>
          </div>
          <button className="button ghost" onClick={() => void signOut()}>
            {t("signOut")}
          </button>
        </header>
        {business.error && (
          <p className="error business-error" role="alert">
            {business.error}
          </p>
        )}
        {page === "discover" && <Discover />}
        {page === "bookings" && <Bookings />}
        {page === "membership" && <Membership />}
        {page === "entryPass" && <EntryPass />}
        {page === "operations" && <Operations />}
        {page === "orders" && <Orders />}
        {page === "accessScanner" && <AccessControl />}
        {page === "profile" && <Profile />}
        {page === "settings" && <Settings />}
      </main>
    </div>
  );
}

function NavButton({
  page,
  current,
  setPage,
  label,
  icon,
}: {
  page: Page;
  current: Page;
  setPage(page: Page): void;
  label: string;
  icon: string;
}) {
  return (
    <button
      className={`nav-item ${page === current ? "active" : ""}`}
      aria-current={page === current ? "page" : undefined}
      onClick={() => setPage(page)}
    >
      <span aria-hidden>{icon}</span>
      {label}
    </button>
  );
}
