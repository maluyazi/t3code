import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text } from "react-native";
import type { Account } from "@app/core";
import { LeFitStore, RemoteLeFitApi } from "@app/lefit-core";
import type { MobileShellContext } from "../shell/types";

const LeFitContext = createContext<LeFitStore | null>(null);

export function MobileLeFitProvider({
  apiUrl,
  getToken,
  account,
  pageId,
  children,
}: {
  apiUrl: string | undefined;
  getToken: () => string | undefined;
  account: Account | undefined;
  workspaceId: string | undefined;
  pageId: string;
  children: ReactNode;
}) {
  const accountRef = useRef<Account | undefined>(account);
  accountRef.current = account;

  const [store] = useState(() => {
    const api = new RemoteLeFitApi(apiUrl ?? "http://127.0.0.1:8080", getToken);
    return new LeFitStore(api, () => accountRef.current);
  });

  useEffect(() => {
    if (!account?.id) {
      store.reset();
      return;
    }
    store.refreshForPage(pageId).catch(() => undefined);
  }, [account?.id, pageId, store]);

  return (
    <LeFitContext.Provider value={store}>{children}</LeFitContext.Provider>
  );
}

export function useMobileLeFit() {
  const store = useContext(LeFitContext);
  if (!store)
    throw new Error("useMobileLeFit must be used inside MobileLeFitProvider");
  return store;
}

export function useMobileLeFitState() {
  const store = useMobileLeFit();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function MobileLeFitErrorBanner({ styles }: MobileShellContext) {
  const state = useMobileLeFitState();
  if (!state.error) return null;
  return <Text style={styles.error}>{state.error}</Text>;
}
