import { useEffect, useMemo, useState } from "react";
import { Login } from "../Login";
import { NavigationProvider, useApp, useAuthState } from "../state";

export function AppShell() {
  const { auth, config, t } = useApp();
  const state = useAuthState();
  const account = state.session?.account;

  const availableWorkspaces = useMemo(() => {
    if (!config.workspaces || config.workspaces.length === 0) return [];
    if (!account) return config.workspaces;
    const matched = config.workspaces.filter(
      (workspace) =>
        !workspace.requiredRole ||
        account.roles.includes(workspace.requiredRole),
    );
    return matched.length > 0 ? matched : [config.workspaces[0]!];
  }, [account, config.workspaces]);

  const [nav, setNav] = useState<{
    accountId?: string | undefined;
    workspaceId?: string | undefined;
    pageId?: string | undefined;
  }>({});

  const scopedNav = nav.accountId === account?.id ? nav : {};
  const activeWorkspace =
    availableWorkspaces.find((item) => item.id === scopedNav.workspaceId) ??
    availableWorkspaces[0];
  const workspaceId = activeWorkspace?.id;

  const visiblePages = useMemo(
    () =>
      config.pages.filter(
        (item) => !item.workspace || item.workspace === workspaceId,
      ),
    [config.pages, workspaceId],
  );

  const activePage =
    visiblePages.find((item) => item.id === scopedNav.pageId) ??
    visiblePages.find((item) => item.id === activeWorkspace?.defaultPage) ??
    visiblePages[0];
  const pageId =
    activePage?.id ??
    activeWorkspace?.defaultPage ??
    config.pages[0]?.id ??
    "profile";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === ",") {
        event.preventDefault();
        setNav((prev) => ({
          ...prev,
          accountId: account?.id,
          pageId: "settings",
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [account?.id]);

  const navigation = useMemo(
    () => ({
      workspaceId,
      pageId,
      setWorkspace(nextId: string) {
        const target = availableWorkspaces.find((item) => item.id === nextId);
        setNav({
          accountId: account?.id,
          workspaceId: nextId,
          pageId: target?.defaultPage ?? pageId,
        });
      },
      setPage(nextPageId: string) {
        setNav({
          accountId: account?.id,
          workspaceId,
          pageId: nextPageId,
        });
      },
    }),
    [account?.id, availableWorkspaces, pageId, workspaceId],
  );

  const ExtraProvider = config.extraProvider;
  const content = (
    <>
      {state.status === "restoring" ? (
        <main className="centered">
          <span className="spinner" aria-label={t("loading")} />
        </main>
      ) : state.status === "anonymous" || !account ? (
        <Login />
      ) : (
        <div className="app-shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark">{config.brandMark}</span>
              <span>{t("appName")}</span>
            </div>
            {availableWorkspaces.length > 1 && (
              <div className="workspace-switch">
                {availableWorkspaces.map((workspace) => (
                  <button
                    key={workspace.id}
                    className={workspace.id === workspaceId ? "selected" : ""}
                    onClick={() => navigation.setWorkspace(workspace.id)}
                  >
                    {t(workspace.labelKey)}
                  </button>
                ))}
              </div>
            )}
            <nav aria-label="Main navigation">
              {visiblePages.map((item) => (
                <button
                  key={item.id}
                  className={`nav-item ${item.id === activePage?.id ? "active" : ""}`}
                  aria-current={item.id === activePage?.id ? "page" : undefined}
                  onClick={() => navigation.setPage(item.id)}
                >
                  <span aria-hidden>{item.icon}</span>
                  {t(item.labelKey)}
                </button>
              ))}
            </nav>
            <div className="account-card">
              <div className="avatar">
                {account.displayName.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <strong>{account.displayName}</strong>
                <small>
                  {config.accountSubtitle
                    ? config.accountSubtitle(account, workspaceId, t)
                    : account.phone || account.email}
                </small>
              </div>
            </div>
          </aside>
          <main className="main-content">
            <header className="topbar">
              <div>
                <p className="eyebrow">
                  {activeWorkspace?.eyebrow ??
                    config.defaultEyebrow ??
                    "WORKSPACE"}
                </p>
                <h1>{activePage ? t(activePage.labelKey) : ""}</h1>
              </div>
              <button
                className="button ghost"
                onClick={() => void auth.signOut()}
              >
                {t("signOut")}
              </button>
            </header>
            {config.renderBanner?.()}
            {activePage?.render()}
          </main>
        </div>
      )}
    </>
  );

  return (
    <NavigationProvider value={navigation}>
      {ExtraProvider ? <ExtraProvider>{content}</ExtraProvider> : content}
    </NavigationProvider>
  );
}
