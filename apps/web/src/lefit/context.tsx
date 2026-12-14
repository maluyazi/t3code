import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { LeFitStore, RemoteLeFitApi } from "@app/lefit-core";
import { useApp, useAuthState, useShellNavigation } from "../state";

const LeFitContext = createContext<LeFitStore | null>(null);

export function LeFitProvider({ children }: { children: ReactNode }) {
  const { apiUrl, auth, getToken } = useApp();
  const authState = useAuthState();
  const { pageId } = useShellNavigation();
  const accountId = authState.session?.account.id;

  const [store] = useState(() => {
    const api = new RemoteLeFitApi(apiUrl ?? "http://127.0.0.1:8080", getToken);
    return new LeFitStore(api, () => auth.getState().session?.account);
  });

  useEffect(() => {
    if (!accountId) {
      store.reset();
      return;
    }
    store.refreshForPage(pageId).catch(() => undefined);
  }, [accountId, pageId, store]);

  return (
    <LeFitContext.Provider value={store}>{children}</LeFitContext.Provider>
  );
}

export function useLeFit() {
  const store = useContext(LeFitContext);
  if (!store) throw new Error("useLeFit must be used inside LeFitProvider");
  return store;
}

export function useLeFitState() {
  const store = useLeFit();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function LeFitErrorBanner() {
  const state = useLeFitState();
  if (!state.error) return null;
  return (
    <p className="error business-error" role="alert">
      {state.error}
    </p>
  );
}

export function LeFitNoticeBanner() {
  const { notices, t } = useApp();
  const items = useSyncExternalStore(
    notices.subscribe,
    () => notices.snapshot,
    () => notices.snapshot,
  );
  const unread = items.filter((item) => !item.read);
  const latest = unread[0];
  if (!latest) return null;

  return (
    <div className="notice-banner" aria-live="polite">
      <div>
        <strong>{latest.title}</strong>
        {latest.body ? <span> · {latest.body}</span> : null}
      </div>
      <button
        type="button"
        className="button ghost"
        onClick={() => notices.markAllRead()}
      >
        {t("dismiss")}
      </button>
    </div>
  );
}

export function runSafe(action: () => Promise<unknown>) {
  void action().catch(() => undefined);
}
